import type { LogFilter } from '../shared/protocol.ts'

export interface SavedLogView {
  hashes: string[]
  filter: LogFilter
  depth: number
}

function read<T>(key: string): T | undefined {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The panel still works when browser storage is unavailable.
  }
}

export function readLogView(key: string): SavedLogView | undefined {
  return read<SavedLogView>(`git-log.selection.${key}`)
}

export function writeLogView(key: string, view: SavedLogView): void {
  write(`git-log.selection.${key}`, view)
}

export interface FileTreeState {
  folded: Set<string>
  save(): void
}

export function readFileTree(mode: string, root: string, previousViewKey: string, selectedHash?: string): FileTreeState {
  const key = `git-log.folded-folders.${JSON.stringify([mode, root])}`
  let paths = read<string[]>(key)
  if (!paths) {
    const previous = read<[string, string[]][]>(`git-log.file-tree.${previousViewKey}`)
    paths = previous?.find(([commit]) => commit === selectedHash)?.[1] ?? previous?.[0]?.[1]
    if (paths) write(key, paths)
  }
  const folded = new Set(paths)
  return { folded, save: () => write(key, [...folded]) }
}
