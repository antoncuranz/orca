import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  isPluginWorkspaceRelativePath,
  PLUGIN_HOST_ID_MAX_LENGTH,
  PLUGIN_HOST_TEXT_MAX_LENGTH,
  pluginWorkspaceIdSchema
} from './plugin-host-api-workspace-methods'
import { spec, WORKER_ONLY } from './plugin-host-method-spec'

/** Host API 1.11: one file's changes between two commits, in Orca's own diff tab. */

// Not the lockfile's PLUGIN_COMMIT_PATTERN: importing it bundles the manifest schemas into frames.
const COMMIT_ID = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

const workspaceFilePath = lazyZodSchema(() =>
  z
    .string()
    .min(1)
    .max(PLUGIN_HOST_ID_MAX_LENGTH)
    .refine(isPluginWorkspaceRelativePath, 'path must be relative and inside the workspace')
)
const commitId = lazyZodSchema(() =>
  z.string().regex(COMMIT_ID, 'must be a full lowercase commit id')
)

const editorOpenCommitDiffParams = lazyZodSchema(() =>
  z.strictObject({
    workspaceId: pluginWorkspaceIdSchema,
    /** The file at `commit`, relative to the workspace, `/`-separated. */
    path: workspaceFilePath,
    /** The file's path at `base` when it was renamed or copied. */
    oldPath: workspaceFilePath.optional(),
    /** The right side: the file as this commit has it. */
    commit: commitId,
    /** The left side: any earlier commit, so a range of commits shows as one diff; null when the
     *  file did not exist before (a root commit, or a file the range added). */
    base: commitId.nullable(),
    /** Shown in the tab; derived from `base` and `oldPath` when absent. */
    status: z.enum(['modified', 'added', 'deleted', 'renamed', 'copied']).optional(),
    /** A one-line description of the change, such as the commit subject. */
    subject: z.string().max(PLUGIN_HOST_TEXT_MAX_LENGTH).optional(),
    preview: z.boolean().optional()
  })
)
const editorOpenCommitChangesParams = lazyZodSchema(() =>
  z.strictObject({
    workspaceId: pluginWorkspaceIdSchema,
    commit: commitId,
    subject: z.string().max(PLUGIN_HOST_TEXT_MAX_LENGTH).optional(),
    preview: z.boolean().optional()
  })
)
const editorOpenCommitDiffResult = lazyZodSchema(() => z.object({ opened: z.literal(true) }))

export const PLUGIN_EDITOR_COMMIT_DIFF_API = {
  'editor.openCommitDiff': spec({
    summary:
      "Opens one file's changes between two commits in Orca's diff tab: `base` on the left, `commit` on the right. `base` can be any earlier commit. Hosts offering `editor.openCommitChanges` also accept `preview: true` for a replaceable tab. Desktop app only.",
    since: 11,
    scope: 'any-workspace',
    capability: 'workspace:write',
    mutation: true,
    surfaces: WORKER_ONLY,
    params: editorOpenCommitDiffParams,
    result: editorOpenCommitDiffResult
  }),
  'editor.openCommitChanges': spec({
    summary:
      'Opens all changes in a commit against its first parent in Orca’s combined diff. Pass `preview: true` for a replaceable tab. Desktop app only.',
    since: 11,
    scope: 'any-workspace',
    capability: 'workspace:write',
    mutation: true,
    surfaces: WORKER_ONLY,
    params: editorOpenCommitChangesParams,
    result: editorOpenCommitDiffResult
  })
}
