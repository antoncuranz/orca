import type { editor, IPosition } from 'monaco-editor'

export function diffTargetPosition(
  diffEditor: editor.IStandaloneDiffEditor,
  side: 'original' | 'modified'
): IPosition | null {
  const modified = diffEditor.getModifiedEditor()
  const target = modified.getModel()
  if (!target || side === 'modified') {
    return modified.getPosition()
  }
  const original = diffEditor.getOriginalEditor().getPosition()
  const changes = diffEditor.getLineChanges()
  if (!original || !changes) {
    return modified.getPosition()
  }

  let lineOffset = 0
  for (const change of changes) {
    const originalEnd = change.originalEndLineNumber
    const modifiedEnd = change.modifiedEndLineNumber
    // Monaco puts an empty range's start on the preceding line and sets its end to zero.
    const originalStart = change.originalStartLineNumber + (originalEnd === 0 ? 1 : 0)
    if (original.lineNumber < originalStart) {
      break
    }
    if (original.lineNumber <= originalEnd) {
      const lineNumber = modifiedEnd
        ? Math.min(
            change.modifiedStartLineNumber + original.lineNumber - originalStart,
            modifiedEnd
          )
        : change.modifiedStartLineNumber + 1
      return target.validatePosition({ lineNumber, column: modifiedEnd ? original.column : 1 })
    }
    lineOffset =
      (modifiedEnd || change.modifiedStartLineNumber) -
      (originalEnd || change.originalStartLineNumber)
  }
  return target.validatePosition({ ...original, lineNumber: original.lineNumber + lineOffset })
}
