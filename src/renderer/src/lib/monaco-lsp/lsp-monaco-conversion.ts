/** Pure LSP↔Monaco shape converters. LSP is 0-based, Monaco 1-based; both use
 *  UTF-16 columns, so only the off-by-one shift is needed. Monaco enum objects
 *  are passed in by the caller so this module stays import-free and node-testable. */

import type { IRange, languages } from 'monaco-editor'
import { jsonObject, jsonProperty } from '../../../../shared/json-stream/json-value-property'

export const LSP_MARKER_OWNER = 'orca-lsp'

export type LspPosition = { line: number; character: number }
export type LspRange = { start: LspPosition; end: LspPosition }

export function toLspPosition(position: { lineNumber: number; column: number }): LspPosition {
  return { line: position.lineNumber - 1, character: position.column - 1 }
}

export function lspRangeToMonaco(range: LspRange): IRange {
  return {
    startLineNumber: range.start.line + 1,
    startColumn: range.start.character + 1,
    endLineNumber: range.end.line + 1,
    endColumn: range.end.character + 1
  }
}

function readPosition(value: unknown): LspPosition | undefined {
  const position = jsonObject(value)
  if (typeof position?.line === 'number' && typeof position.character === 'number') {
    return { line: position.line, character: position.character }
  }
  return undefined
}

function readRange(value: unknown): LspRange | undefined {
  const range = jsonObject(value)
  const start = readPosition(range?.start)
  const end = readPosition(range?.end)
  return start && end ? { start, end } : undefined
}

function markedStringToMarkdown(content: unknown): string {
  if (typeof content === 'string') {
    return content
  }
  const part = jsonObject(content)
  if (typeof part?.value !== 'string') {
    return ''
  }
  if (typeof part.language === 'string' && part.language) {
    return `\`\`\`${part.language}\n${part.value}\n\`\`\``
  }
  return part.value
}

export function lspHoverToMonaco(result: unknown): languages.Hover | null {
  const hover = jsonObject(result)
  const parts = Array.isArray(hover?.contents) ? hover.contents : [hover?.contents]
  const contents = parts
    .map(markedStringToMarkdown)
    .filter((value) => value.trim().length > 0)
    .map((value) => ({ value }))
  if (contents.length === 0) {
    return null
  }
  const range = readRange(hover?.range)
  return range ? { contents, range: lspRangeToMonaco(range) } : { contents }
}

export function lspDefinitionToLocations(result: unknown): { uri: string; range: IRange }[] {
  const items: unknown[] = Array.isArray(result) ? result : [result]
  return items.flatMap((item) => {
    const location = jsonObject(item)
    const uri = location?.targetUri ?? location?.uri
    const range = readRange(
      location?.targetSelectionRange ?? location?.targetRange ?? location?.range
    )
    return typeof uri === 'string' && range ? [{ uri, range: lspRangeToMonaco(range) }] : []
  })
}

// LSP CompletionItemKind codes (1-based) by Monaco kind name.
const LSP_COMPLETION_KIND_NAMES = [
  'Text',
  'Method',
  'Function',
  'Constructor',
  'Field',
  'Variable',
  'Class',
  'Interface',
  'Module',
  'Property',
  'Unit',
  'Value',
  'Enum',
  'Keyword',
  'Snippet',
  'Color',
  'File',
  'Reference',
  'Folder',
  'EnumMember',
  'Constant',
  'Struct',
  'Event',
  'Operator',
  'TypeParameter'
] as const

type CompletionKindName = (typeof LSP_COMPLETION_KIND_NAMES)[number]

export function lspCompletionToMonaco(
  result: unknown,
  defaultRange: IRange,
  enums: {
    kinds: { Text: languages.CompletionItemKind } & Partial<
      Record<CompletionKindName, languages.CompletionItemKind>
    >
    snippetRule: languages.CompletionItemInsertTextRule
  }
): { suggestions: languages.CompletionItem[]; incomplete: boolean } {
  const list = jsonObject(result)
  const items: unknown[] = Array.isArray(result)
    ? result
    : Array.isArray(list?.items)
      ? list.items
      : []
  const suggestions = items.flatMap((raw): languages.CompletionItem[] => {
    const item = jsonObject(raw)
    if (typeof item?.label !== 'string') {
      return []
    }
    const edit = jsonObject(item.textEdit)
    const editRange = readRange(edit?.range ?? edit?.insert)
    const kindName =
      LSP_COMPLETION_KIND_NAMES[(typeof item.kind === 'number' ? item.kind : 1) - 1] ?? 'Text'
    const insertText = edit?.newText ?? item.insertText
    const suggestion: languages.CompletionItem = {
      label: item.label,
      kind: enums.kinds[kindName] ?? enums.kinds.Text,
      insertText: typeof insertText === 'string' ? insertText : item.label,
      range: editRange ? lspRangeToMonaco(editRange) : defaultRange
    }
    if (typeof item.detail === 'string' && item.detail) {
      suggestion.detail = item.detail
    }
    const documentation = markedStringToMarkdown(item.documentation)
    if (documentation) {
      suggestion.documentation = { value: documentation }
    }
    if (typeof item.sortText === 'string' && item.sortText) {
      suggestion.sortText = item.sortText
    }
    if (typeof item.filterText === 'string' && item.filterText) {
      suggestion.filterText = item.filterText
    }
    if (item.insertTextFormat === 2) {
      suggestion.insertTextRules = enums.snippetRule
    }
    return [suggestion]
  })
  return { suggestions, incomplete: list?.isIncomplete === true }
}

export type MonacoMarkerShape = IRange & {
  severity: number
  message: string
  code?: string
  source?: string
}

export function lspDiagnosticsToMonacoMarkers(
  diagnostics: unknown[],
  severities: { Error: number; Warning: number; Info: number; Hint: number }
): MonacoMarkerShape[] {
  const severityByLspCode = [severities.Error, severities.Warning, severities.Info, severities.Hint]
  return diagnostics.flatMap((raw): MonacoMarkerShape[] => {
    const diagnostic = jsonObject(raw)
    const range = readRange(diagnostic?.range)
    if (!range || typeof diagnostic?.message !== 'string') {
      return []
    }
    const code = jsonProperty(diagnostic.code, 'value') ?? diagnostic.code
    const severity = typeof diagnostic.severity === 'number' ? diagnostic.severity : 1
    const marker: MonacoMarkerShape = {
      ...lspRangeToMonaco(range),
      severity: severityByLspCode[severity - 1] ?? severities.Error,
      message: diagnostic.message
    }
    if (typeof code === 'string' || typeof code === 'number') {
      marker.code = String(code)
    }
    if (typeof diagnostic.source === 'string' && diagnostic.source) {
      marker.source = diagnostic.source
    }
    return [marker]
  })
}

/** Null means the current markers should be kept. */
export function lspPullDiagnosticsToItems(result: unknown): unknown[] | null {
  const report = jsonObject(result)
  return report?.kind === 'full' && Array.isArray(report.items) ? report.items : null
}

/** file:// URI → local absolute path (posix or Windows). Null for anything else. */
export function fileUriToPath(uri: string): string | null {
  const match = /^file:\/\/(?<host>[^/]*)(?<path>\/.*)$/i.exec(uri)
  if (!match?.groups) {
    return null
  }
  const host = match.groups.host
  if (host && host !== 'localhost') {
    return null
  }
  let decoded: string
  try {
    decoded = decodeURIComponent(match.groups.path)
  } catch {
    return null
  }
  const driveMatch = /^\/([A-Za-z]:)(\/.*)?$/.exec(decoded)
  if (driveMatch) {
    return `${driveMatch[1]}${(driveMatch[2] ?? '/').replace(/\//g, '\\')}`
  }
  return decoded
}
