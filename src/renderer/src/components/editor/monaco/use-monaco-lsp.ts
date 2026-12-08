import { useEffect } from 'react'
import type { editor } from 'monaco-editor'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { isPairedWebClientWindow } from '@/app-shell/chrome/desktop-window-chrome'
import { attachMonacoLspDocument } from '@/lib/monaco-lsp/monaco-lsp-attach'
import { getConnectionIdFromState } from '@/lib/workspace/ownership/connection-owner-resolution'
import { findFirstIndexedWorktree } from '@/lib/workspace/ownership/worktree-runtime-owner-index'
import { resolveQualifiedIndexedFolderWorkspace } from '@/store/folder-workspaces/folder-workspace-record-index'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { resolveAnnotationPathInsideWorktree } from '../check-details/actions/check-annotation-path'

export function useMonacoLsp(
  codeEditor: editor.ICodeEditor | null,
  relativePath: string,
  worktreeId: string | undefined
): void {
  const rootPath = useAppStoreFields(
    ['folderWorkspaces', 'projectGroups', 'repos', 'worktreesByRepo'],
    (state) => {
      if (
        !codeEditor ||
        !worktreeId ||
        isPairedWebClientWindow() ||
        getConnectionIdFromState(state, worktreeId) !== null
      ) {
        return null
      }
      const workspace = parseWorkspaceKey(worktreeId)
      if (workspace?.type === 'folder') {
        const folder = resolveQualifiedIndexedFolderWorkspace(state, workspace.folderWorkspaceId)
        return folder.kind === 'selected' ? folder.value.workspace.folderPath : null
      }
      return findFirstIndexedWorktree(selectWorktreesByRepo(state), worktreeId)?.path ?? null
    }
  )

  useEffect(() => {
    if (!codeEditor || !worktreeId || !rootPath) {
      return
    }
    const resolved = resolveAnnotationPathInsideWorktree(rootPath, relativePath)
    if (!resolved) {
      return
    }

    let detach: (() => void) | undefined
    const attach = (): void => {
      detach?.()
      const model = codeEditor.getModel()
      detach =
        model && !model.isDisposed()
          ? attachMonacoLspDocument({
              model,
              filePath: resolved.absolutePath,
              rootPath,
              worktreeId,
              languageId: model.getLanguageId()
            })
          : undefined
    }
    attach()
    const modelChange = codeEditor.onDidChangeModel(attach)
    const languageChange = codeEditor.onDidChangeModelLanguage(attach)
    return () => {
      modelChange.dispose()
      languageChange.dispose()
      detach?.()
    }
  }, [codeEditor, worktreeId, rootPath, relativePath])
}
