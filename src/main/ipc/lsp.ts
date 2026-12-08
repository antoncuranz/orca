import { app, ipcMain, type WebContents } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { realpath } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import type { Store } from '../persistence/loading-store/store'
import { isWslUncPath } from '../../shared/file-access/wsl-paths'
import { jsonProperty } from '../../shared/json-stream/json-value-property'
import {
  LSP_REQUEST_METHODS,
  normalizeJavaLanguageServer,
  type LspChangeDocumentArgs,
  type LspCloseDocumentArgs,
  type LspOpenDocumentArgs,
  type LspOpenDocumentResult,
  type LspRequestArgs
} from '../../shared/lsp-types'
import { createLspSessionManager } from '../lsp/lsp-session-manager'
import { createLspServerSpawner } from '../lsp/lsp-server-spawn'
import { hasRemoteFilesystemOwner } from './filesystem/access/remote-filesystem-owner'
import { resolveRegisteredWorktreePath } from './worktrees/removal/registered-worktree-roots-cache'
import { isDescendantOrEqualExact } from '../filesystem/local-file-io/filesystem-path-containment'

export function registerLspHandlers(store: Store, ipc: IpcHandleRegistrar = ipcMain): void {
  const manager = createLspSessionManager({
    spawnServer: (descriptor, rootPath) =>
      createLspServerSpawner(join(app.getPath('userData'), 'language-servers'))(
        descriptor,
        rootPath
      ),
    javaLanguageServer: normalizeJavaLanguageServer(store.getSettings()?.javaLanguageServer)
  })
  const rendererDocuments = new Map<WebContents, Map<string, LspCloseDocumentArgs[]>>()
  const observedRenderers = new WeakSet<WebContents>()
  const documentKey = (sessionId: string, fileUri: string): string => `${sessionId} ${fileUri}`

  function documentsFor(sender: WebContents): Map<string, LspCloseDocumentArgs[]> {
    let documents = rendererDocuments.get(sender)
    if (!documents) {
      documents = new Map()
      rendererDocuments.set(sender, documents)
    }
    if (!observedRenderers.has(sender)) {
      observedRenderers.add(sender)
      const closeAll = (): void => {
        const current = rendererDocuments.get(sender)
        rendererDocuments.delete(sender)
        for (const attachments of current?.values() ?? []) {
          for (const { sessionId, fileUri } of attachments) {
            manager.closeDocument(sessionId, fileUri)
          }
        }
      }
      sender.once('destroyed', closeAll)
      sender.on('render-process-gone', closeAll)
      sender.on('did-start-navigation', (details) => {
        if (details.isMainFrame && !details.isSameDocument) {
          closeAll()
        }
      })
    }
    return documents
  }

  manager.onDiagnostics((payload) => {
    const key = documentKey(payload.sessionId, payload.fileUri)
    for (const [contents, documents] of rendererDocuments) {
      if (documents.has(key) && !contents.isDestroyed()) {
        contents.send('lsp:diagnostics', payload)
      }
    }
  })
  app.on('will-quit', () => manager.disposeAll())

  ipc.handle(
    'lsp:openDocument',
    async ({ sender }, args: LspOpenDocumentArgs): Promise<LspOpenDocumentResult> => {
      if (!isAbsolute(args.filePath) || !isAbsolute(args.rootPath) || isWslUncPath(args.rootPath)) {
        throw new Error('LSP requires native local workspace paths')
      }
      const documents = documentsFor(sender)
      const candidateRoot = resolve(args.rootPath)
      const groups = store.getProjectGroups()
      const registeredFolder = store.getFolderWorkspaces().some((folder) => {
        if (resolve(folder.folderPath) !== candidateRoot) {
          return false
        }
        const group = groups.find(({ id }) => id === folder.projectGroupId)
        return !hasRemoteFilesystemOwner({
          connectionId: folder.connectionId ?? group?.connectionId,
          executionHostId: folder.executionHostId ?? group?.executionHostId
        })
      })
      // Launching a server requires a registered workspace, since it can load project build code.
      if (!registeredFolder) {
        await resolveRegisteredWorktreePath(candidateRoot, store)
      }
      if (!isDescendantOrEqualExact(resolve(args.filePath), candidateRoot)) {
        throw new Error('LSP document must be inside its workspace root')
      }
      // Check the real paths as well, so a symlink cannot attach a file outside the checkout.
      const [filePath, rootPath] = await Promise.all([
        realpath(args.filePath),
        realpath(candidateRoot)
      ])
      if (filePath === rootPath || !isDescendantOrEqualExact(filePath, rootPath)) {
        throw new Error('LSP document must be inside its workspace root')
      }
      const opened = await manager.openDocument({
        filePath,
        rootPath,
        languageId: args.languageId,
        text: args.text
      })
      const { sessionId, fileUri } = opened
      if (sessionId && fileUri) {
        if (rendererDocuments.get(sender) !== documents) {
          manager.closeDocument(sessionId, fileUri)
        } else {
          const key = documentKey(sessionId, fileUri)
          const attachments = documents.get(key) ?? []
          attachments.push({ sessionId, fileUri })
          documents.set(key, attachments)
        }
      }
      return { ...opened, serverRootPath: rootPath }
    }
  )

  ipc.handle('lsp:changeDocument', ({ sender }, args: LspChangeDocumentArgs): void => {
    const key = documentKey(args.sessionId, args.fileUri)
    if (rendererDocuments.get(sender)?.has(key)) {
      manager.changeDocument(args.sessionId, args.fileUri, args.text)
    }
  })

  ipc.handle('lsp:closeDocument', ({ sender }, args: LspCloseDocumentArgs): void => {
    const key = documentKey(args.sessionId, args.fileUri)
    const documents = rendererDocuments.get(sender)
    const attachments = documents?.get(key)
    if (attachments?.pop()) {
      if (attachments.length === 0) {
        documents?.delete(key)
      }
      manager.closeDocument(args.sessionId, args.fileUri)
    }
  })

  ipc.handle('lsp:request', ({ sender }, args: LspRequestArgs): Promise<unknown> => {
    const uri = jsonProperty(jsonProperty(args.params, 'textDocument'), 'uri')
    if (
      !LSP_REQUEST_METHODS.includes(args.method) ||
      typeof uri !== 'string' ||
      !rendererDocuments.get(sender)?.has(documentKey(args.sessionId, uri))
    ) {
      return Promise.reject(new Error('Unsupported LSP request or unopened document'))
    }
    return manager.request(args.sessionId, args.method, args.params)
  })
}
