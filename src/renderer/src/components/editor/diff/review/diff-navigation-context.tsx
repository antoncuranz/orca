import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { editor, IPosition } from 'monaco-editor'
import { installMonacoDiffChangeNavigationShortcut } from '../../commands/editor-shortcuts'
import { diffTargetPosition } from './diff-target-position'

export type DiffEditorRegistrationContextValue = {
  registerDiffEditor: (editor: editor.IStandaloneDiffEditor) => void
  unregisterDiffEditor: (editor: editor.IStandaloneDiffEditor) => void
}

export type DiffNavigationContextValue = {
  goToPreviousDiff: () => void
  goToNextDiff: () => void
  changeCount: number
  getTargetPosition: () => IPosition | null
}

const noop = (): void => {}

// Separate registration from counts so diff recomputation rerenders header controls without waking Monaco consumers.
const DiffEditorRegistrationContext = createContext<DiffEditorRegistrationContextValue>({
  registerDiffEditor: noop,
  unregisterDiffEditor: noop
})

const DiffNavigationContext = createContext<DiffNavigationContextValue>({
  goToPreviousDiff: noop,
  goToNextDiff: noop,
  changeCount: 0,
  getTargetPosition: () => null
})

function countChanges(diffEditor: editor.IStandaloneDiffEditor): number {
  return diffEditor.getLineChanges()?.length ?? 0
}

export function DiffNavigationProvider({
  children
}: {
  children: React.ReactNode
}): React.JSX.Element {
  const editorRef = useRef<editor.IStandaloneDiffEditor | null>(null)
  const cursorSideRef = useRef<'original' | 'modified'>('modified')
  const updateSubRef = useRef<{ dispose: () => void } | null>(null)
  // Share the registered editor across header buttons and F7/Shift+F7 shortcuts.
  const shortcutCleanupRef = useRef<(() => void) | null>(null)
  // Use state so sibling header controls repaint when diff computation changes their enabled state.
  const [changeCount, setChangeCount] = useState(0)

  const registerDiffEditor = useCallback((diffEditor: editor.IStandaloneDiffEditor) => {
    editorRef.current = diffEditor
    cursorSideRef.current = 'modified'
    updateSubRef.current?.dispose()
    const subscriptions = [
      diffEditor.onDidUpdateDiff(() => {
        // Ignore stale editor callbacks after a fast registration swap.
        if (editorRef.current === diffEditor) {
          setChangeCount(countChanges(diffEditor))
        }
      }),
      diffEditor.getOriginalEditor().onDidFocusEditorText(() => {
        cursorSideRef.current = 'original'
      }),
      diffEditor.getModifiedEditor().onDidFocusEditorText(() => {
        cursorSideRef.current = 'modified'
      })
    ]
    updateSubRef.current = { dispose: () => subscriptions.forEach((sub) => sub.dispose()) }
    shortcutCleanupRef.current?.()
    shortcutCleanupRef.current = installMonacoDiffChangeNavigationShortcut(diffEditor)
    setChangeCount(countChanges(diffEditor))
  }, [])

  const unregisterDiffEditor = useCallback((diffEditor: editor.IStandaloneDiffEditor) => {
    // A stale disposal must not clear a newly registered replacement editor.
    if (editorRef.current !== diffEditor) {
      return
    }
    updateSubRef.current?.dispose()
    updateSubRef.current = null
    shortcutCleanupRef.current?.()
    shortcutCleanupRef.current = null
    editorRef.current = null
    setChangeCount(0)
  }, [])

  const goToPreviousDiff = useCallback(() => {
    editorRef.current?.goToDiff('previous')
  }, [])

  const goToNextDiff = useCallback(() => {
    editorRef.current?.goToDiff('next')
  }, [])

  const getTargetPosition = useCallback(() => {
    const diffEditor = editorRef.current
    return diffEditor ? diffTargetPosition(diffEditor, cursorSideRef.current) : null
  }, [])

  useEffect(() => {
    return () => {
      updateSubRef.current?.dispose()
      updateSubRef.current = null
      shortcutCleanupRef.current?.()
      shortcutCleanupRef.current = null
    }
  }, [])

  const registrationValue = useMemo(
    () => ({ registerDiffEditor, unregisterDiffEditor }),
    [registerDiffEditor, unregisterDiffEditor]
  )
  const navigationValue = useMemo(
    () => ({
      goToPreviousDiff,
      goToNextDiff,
      changeCount,
      getTargetPosition
    }),
    [goToPreviousDiff, goToNextDiff, changeCount, getTargetPosition]
  )

  return (
    <DiffEditorRegistrationContext.Provider value={registrationValue}>
      <DiffNavigationContext.Provider value={navigationValue}>
        {children}
      </DiffNavigationContext.Provider>
    </DiffEditorRegistrationContext.Provider>
  )
}

export function useDiffEditorRegistration(): DiffEditorRegistrationContextValue {
  return useContext(DiffEditorRegistrationContext)
}

export function useDiffNavigation(): DiffNavigationContextValue {
  return useContext(DiffNavigationContext)
}
