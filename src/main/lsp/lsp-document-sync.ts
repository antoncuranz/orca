import { jsonProperty } from '../../shared/json-stream/json-value-property'
import type { LspTextEnd, OpenDocumentState } from './lsp-session-state'

export function usesIncrementalLspSync(capabilities: unknown): boolean {
  const sync = jsonProperty(capabilities, 'textDocumentSync')
  return sync === 2 || jsonProperty(sync, 'change') === 2
}

function getLspTextEnd(text: string): LspTextEnd {
  let line = 0
  let lineStart = 0
  for (const ending of text.matchAll(/\r\n|\r|\n/g)) {
    line++
    lineStart = ending.index + ending[0].length
  }
  return { line, character: text.length - lineStart }
}

export function createLspDocumentState(
  fileUri: string,
  text: string,
  incrementalSync: boolean
): OpenDocumentState {
  return { fileUri, version: 1, refCount: 1, textEnd: incrementalSync ? getLspTextEnd(text) : null }
}

function changeLspDocumentText(document: OpenDocumentState, text: string) {
  const end = document.textEnd
  if (!end) {
    return { text }
  }
  // Monaco supplies full text. Replace the previous buffer with one ranged LSP edit.
  document.textEnd = getLspTextEnd(text)
  return { text, range: { start: { line: 0, character: 0 }, end } }
}

export function buildLspDocumentChange(document: OpenDocumentState, text: string) {
  return {
    textDocument: { uri: document.fileUri, version: ++document.version },
    contentChanges: [changeLspDocumentText(document, text)]
  }
}
