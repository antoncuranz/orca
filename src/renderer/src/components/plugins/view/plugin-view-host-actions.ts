import type {
  PluginViewReply,
  PluginViewRequest
} from '../../../../../shared/plugins/view/plugin-view-protocol'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'
import { dispatchAppCommand } from '@/lib/app-commands/app-command-dispatch'
import { useAppStore } from '@/store'
import { getIndexedWorktreeMap } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import {
  selectFolderWorkspaces,
  selectWorktreesByRepo
} from '@/store/workspaces/catalog/workspace-record-fields'
import { parseWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { getEditorFileReadContext } from '@/lib/editor/file-operations/editor-file-operation-owner'
import { getRuntimeGitCommitCompare } from '@/runtime/source-control/git/runtime-git-diff-client'

/** A plugin worker's `editor.open`, `editor.openCommitDiff` and `commands.run`, run in this window. */

const fail = (requestId: string, code: string, message: string): PluginViewReply => ({
  requestId,
  ok: false,
  code,
  message
})

const slashPath = (relativePath: string): string =>
  relativePath.split(/[\\/]/).filter(Boolean).join('/')

/** The workspace path and a relative one joined with the workspace's own separator. */
function workspaceFilePath(worktreePath: string, relativePath: string): string {
  const separator = worktreePath.includes('\\') && !worktreePath.includes('/') ? '\\' : '/'
  const parts = relativePath.split(/[\\/]/).filter((part) => part !== '' && part !== '.')
  return [worktreePath.replace(/[\\/]+$/, ''), ...parts].join(separator)
}

/** A `workspace.list` id (a worktree id, its host-naming `identity:` key, or a folder key) as
 *  this window's workspace id and folder path. */
function resolveWorkspace(workspaceId: string): { id: string; root: string } | null {
  const state = useAppStore.getState()
  const scope = parseWorkspaceKey(workspaceId)
  if (scope?.type === 'folder') {
    const folder = selectFolderWorkspaces(state)?.find(
      (entry) => entry.id === scope.folderWorkspaceId
    )
    return folder ? { id: workspaceId, root: folder.folderPath } : null
  }
  const worktrees = selectWorktreesByRepo(state)
  const identity = workspaceId.startsWith('identity:') ? workspaceId.slice(9) : null
  const worktree = identity
    ? Object.values(worktrees)
        .flat()
        .find((entry) => entry.identity?.key === identity)
    : getIndexedWorktreeMap(worktrees).get(workspaceId)
  return worktree ? { id: worktree.id, root: worktree.path } : null
}

export function openWorkspaceFile(
  request: Extract<PluginViewRequest, { kind: 'open-file' }>
): PluginViewReply {
  const { requestId, worktreeId, relativePath } = request
  const workspace = resolveWorkspace(worktreeId)
  if (!workspace) {
    return fail(requestId, 'workspace_not_found', `This window does not list ${worktreeId}.`)
  }
  const filePath = workspaceFilePath(workspace.root, relativePath)
  useAppStore.getState().openFile(
    {
      filePath,
      relativePath: slashPath(relativePath),
      worktreeId: workspace.id,
      language: detectLanguage(filePath),
      mode: 'edit'
    },
    { preview: false }
  )
  return { requestId, ok: true }
}

export function openWorkspaceCommitDiff(
  request: Extract<PluginViewRequest, { kind: 'open-commit-diff' }>
): PluginViewReply {
  const { requestId, worktreeId, commitOid, baseOid, status, subject, preview } = request
  const workspace = resolveWorkspace(worktreeId)
  if (!workspace) {
    return fail(requestId, 'workspace_not_found', `This window does not list ${worktreeId}.`)
  }
  const path = slashPath(request.relativePath)
  const oldPath = request.oldRelativePath ? slashPath(request.oldRelativePath) : undefined
  const renamed = oldPath !== undefined && oldPath !== path
  useAppStore.getState().openCommitDiff(
    workspace.id,
    workspace.root,
    {
      path,
      status: status ?? (baseOid === null ? 'added' : renamed ? 'renamed' : 'modified'),
      ...(renamed ? { oldPath } : {})
    },
    {
      commitOid,
      parentOid: baseOid,
      compareRef: commitOid.slice(0, 7),
      baseRef: baseOid ? baseOid.slice(0, 7) : 'empty tree',
      ...(subject ? { subject } : {})
    },
    detectLanguage(path),
    { preview, selection: preview ? 'background' : 'focus' }
  )
  return { requestId, ok: true }
}

export async function openWorkspaceCommitChanges(
  request: Extract<PluginViewRequest, { kind: 'open-commit-changes' }>
): Promise<PluginViewReply> {
  const { requestId, worktreeId, commitOid, subject, preview } = request
  const workspace = resolveWorkspace(worktreeId)
  if (!workspace) {
    return fail(requestId, 'workspace_not_found', `This window does not list ${worktreeId}.`)
  }
  const { target, connectionId } = getEditorFileReadContext(
    useAppStore.getState(),
    { worktreeId: workspace.id },
    workspace.root
  )
  const { summary, entries } = await getRuntimeGitCommitCompare(
    { target, connectionId, worktreeId: workspace.id, worktreePath: workspace.root },
    commitOid
  )
  if (summary.status !== 'ready') {
    return fail(requestId, 'action_failed', summary.errorMessage ?? 'Failed to load commit diff')
  }
  useAppStore
    .getState()
    .openCommitAllDiffs(workspace.id, workspace.root, summary, entries, subject, undefined, {
      preview,
      selection: preview ? 'background' : 'focus'
    })
  return { requestId, ok: true }
}

/** `workspace.open` of a folder workspace: the runtime activates Git worktrees only. */
export function openFolderWorkspace(
  request: Extract<PluginViewRequest, { kind: 'open-folder-workspace' }>
): PluginViewReply {
  const { requestId, folderWorkspaceId } = request
  const state = useAppStore.getState()
  if (!selectFolderWorkspaces(state)?.some((folder) => folder.id === folderWorkspaceId)) {
    return fail(requestId, 'workspace_not_found', `This window does not list that folder.`)
  }
  state.setActiveFolderWorkspace(folderWorkspaceId)
  return { requestId, ok: true }
}

// Rule: the raw built-in handler, never a wrapper that runs a plugin's replacement first, or a
// replacement that calls commands.run for Orca's own version would call itself.
export function runBuiltInAction(
  request: Extract<PluginViewRequest, { kind: 'run-action' }>
): PluginViewReply {
  return dispatchAppCommand(request.action, 'plugin-host')
    ? { requestId: request.requestId, ok: true }
    : fail(request.requestId, 'action_unavailable', `${request.action} cannot run in this view.`)
}
