import { relative } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import type { CommitTabRequest, DiffTabRequest } from '../shared/protocol.ts'
import type { Git } from './git.ts'
import { EMPTY_TREE } from './log.ts'
import type { Workspace } from './repo.ts'

/** Orca's own diff tab for a file between two commits (host API 1.11). */
const OPEN_COMMIT_DIFF = 'editor.openCommitDiff'

export function supportsCommitPreviews(orca: OrcaWorkerApi): boolean {
  return orca.host.has('editor.openCommitChanges')
}

export async function openNativeCommit(orca: OrcaWorkerApi, workspace: Workspace, req: CommitTabRequest): Promise<boolean> {
  if (relative(req.root, workspace.path) !== '') return false
  const call = orca.host.call as (method: string, params: unknown) => Promise<unknown>
  await call('editor.openCommitChanges', {
    workspaceId: workspace.id,
    commit: req.hash,
    ...(typeof req.subject === 'string' ? { subject: req.subject.slice(0, 4096) } : {}),
    preview: req.preview === true
  })
  return true
}

const STATUS: Record<string, 'added' | 'deleted' | 'renamed' | 'copied'> = { A: 'added', D: 'deleted', R: 'renamed', C: 'copied' }

/** Opens `req.files[req.index]` in Orca's diff tab; false when this Orca cannot, so the caller falls back. */
export async function openNativeDiff(orca: OrcaWorkerApi, git: Git, workspace: Workspace, req: DiffTabRequest): Promise<boolean> {
  // Orca reads both versions at paths relative to the workspace, so it must be the repository root.
  if (!orca.host.has(OPEN_COMMIT_DIFF) || relative(req.root, workspace.path) !== '') return false
  const file = req.files[req.index]
  const range = file.base && file.tip ? { commit: file.tip, base: file.base } : null
  const commit = range?.commit ?? req.hash
  const base = range ? range.base : await firstParent(git, req.hash)
  const subject = range ? undefined : (await git.out(['log', '-1', '--format=%s', req.hash, '--'])).trim()
  // Older CLIs write typings without this method; `has` above is the real check.
  const call = orca.host.call as (method: string, params: unknown) => Promise<unknown>
  try {
    await call(OPEN_COMMIT_DIFF, {
      workspaceId: workspace.id,
      path: file.path,
      ...(file.oldPath ? { oldPath: file.oldPath } : {}),
      commit,
      base: base === EMPTY_TREE ? null : base,
      status: STATUS[file.status[0]] ?? 'modified',
      ...(subject ? { subject } : {}),
      ...(req.preview && supportsCommitPreviews(orca) ? { preview: true } : {})
    })
    return true
  } catch {
    return false
  }
}

async function firstParent(git: Git, hash: string): Promise<string | null> {
  const parents = (await git.out(['rev-list', '--parents', '-n1', hash, '--'])).trim().split(' ').slice(1)
  return parents[0] ?? null
}
