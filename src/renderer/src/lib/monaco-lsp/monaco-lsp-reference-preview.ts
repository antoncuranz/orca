import { setReferencePreviewResolver } from 'monaco-editor/esm/vs/editor/contrib/gotoSymbol/browser/peek/referencesWidget.js'
import type * as Monaco from 'monaco-editor'
import { detectLanguage } from '../../../../shared/editor-language/editor-language-detect'
import { readRuntimeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import { getRuntimeTargetForFileOwner } from '@/lib/files/access/file-owner-runtime-target'
import { getConnectionIdForFile } from '@/lib/workspace/ownership/connection-context'
import { useAppStore } from '@/store'
import {
  getLspEntryForModelUri,
  getLspModelForFile,
  resolveLspWorkspaceFile
} from './monaco-lsp-documents'

export function installLspReferencePreviewResolver(monaco: typeof Monaco): void {
  setReferencePreviewResolver((source) => {
    const sourceModel = source.getModel()
    const sourceEntry = sourceModel && getLspEntryForModelUri(sourceModel.uri.toString())
    if (!sourceEntry) {
      return
    }
    const { worktreeId } = sourceEntry

    const previews = new Map<string, Promise<Monaco.editor.ITextModel | undefined>>()
    const ownedModels = new Set<Monaco.editor.ITextModel>()
    let disposed = false

    async function readPreview(
      filePath: string,
      relativePath: string
    ): Promise<Monaco.editor.ITextModel | undefined> {
      const target = getRuntimeTargetForFileOwner(useAppStore.getState(), worktreeId, undefined)
      if (target?.kind !== 'local' || getConnectionIdForFile(worktreeId, filePath) !== null) {
        return
      }
      const file = await readRuntimeFileContent({
        target,
        filePath,
        worktreeId,
        relativePath
      }).catch(() => undefined)
      if (disposed || !file || file.isBinary || typeof file.content !== 'string') {
        return
      }
      const model = monaco.editor.createModel(file.content, detectLanguage(filePath, file.content))
      ownedModels.add(model)
      return model
    }

    return {
      async resolve(uri) {
        if (uri.scheme !== 'file') {
          return
        }
        const file = resolveLspWorkspaceFile(sourceEntry, uri.toString())
        let model: Monaco.editor.ITextModel | undefined
        if (!disposed && file) {
          model = getLspModelForFile(sourceEntry, file.serverPath)
          if (!model) {
            let preview = previews.get(file.absolutePath)
            if (!preview) {
              preview = readPreview(file.absolutePath, file.relativePath)
              previews.set(file.absolutePath, preview)
            }
            model = await preview
          }
        }
        // The widget owns temporary models. Monaco also holds references for its tree snippets.
        return {
          object: {
            get textEditorModel() {
              return !disposed && model && !model.isDisposed() ? model : undefined
            }
          },
          readOnly: model ? ownedModels.has(model) : true,
          dispose() {}
        }
      },
      dispose() {
        disposed = true
        for (const model of ownedModels) {
          model.dispose()
        }
        ownedModels.clear()
        previews.clear()
      }
    }
  })
}
