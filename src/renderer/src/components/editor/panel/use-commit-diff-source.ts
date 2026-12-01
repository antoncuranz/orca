import { useEffect, useState } from 'react'
import { getEditorFileReadContext } from '@/lib/editor/file-operations/editor-file-operation-owner'
import { statRuntimePath } from '@/runtime/files/metadata/runtime-file-metadata-client'
import { useAppStore } from '@/store'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'

export function useCommitDiffSource(
  activeFile: OpenFile | null | undefined,
  gitStatusEntries: readonly GitStatusEntry[] | undefined,
  isVisible: boolean
): boolean {
  const file = activeFile?.diffSource === 'commit' && isVisible ? activeFile : null
  const [checked, setChecked] = useState<{
    file: OpenFile
    status: typeof gitStatusEntries
    exists: boolean
  }>()

  useEffect(() => {
    if (!file) {
      return
    }
    let cancelled = false
    const check = async (): Promise<boolean> => {
      const root = file.filePath.slice(0, -file.relativePath.length - 1)
      const context = getEditorFileReadContext(useAppStore.getState(), file, root)
      const stat = await statRuntimePath(context, file.filePath)
      return !stat.isDirectory
    }
    void check()
      .catch(() => false)
      .then((exists) => {
        if (!cancelled) {
          setChecked({ file, status: gitStatusEntries, exists })
        }
      })
    return () => {
      cancelled = true
    }
  }, [file, gitStatusEntries])

  return checked?.file === file && checked.status === gitStatusEntries && checked.exists
}
