import { expect, it } from 'vitest'
import { buildLspDocumentChange, createLspDocumentState } from './lsp-document-sync'

it('replaces the preceding document version using its UTF-16 end position', () => {
  const uri = 'file:///workspace/Main.java'
  const document = createLspDocumentState(uri, 'first\r\nsecond\r😀x', true)
  expect(buildLspDocumentChange(document, 'updated\n')).toEqual({
    textDocument: { uri, version: 2 },
    contentChanges: [
      {
        text: 'updated\n',
        range: { start: { line: 0, character: 0 }, end: { line: 2, character: 3 } }
      }
    ]
  })
  expect(buildLspDocumentChange(document, '')).toEqual({
    textDocument: { uri, version: 3 },
    contentChanges: [
      { text: '', range: { start: { line: 0, character: 0 }, end: { line: 1, character: 0 } } }
    ]
  })
})
