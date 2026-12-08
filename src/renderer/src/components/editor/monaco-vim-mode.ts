import type { editor } from 'monaco-editor'

/** The focused editor's hooks Ex commands route to: save, close, and the editor for `:set`. */
type VimEditorActions = {
  /** Persist the buffer; resolves `false` (or rejects) when the save fails, so `:wq` can stay open. */
  onWrite: () => void | Promise<boolean>
  onClose: () => void
  /** Whether the buffer has edits not yet written to disk; `:q` refuses to close while true. */
  isDirty: () => boolean
  editor: editor.IStandaloneCodeEditor
}

// Why: monaco-vim registers Ex commands on a process-global Vim singleton, so `:w`/`:q`/`:set` must
// route to whichever editor currently holds focus rather than a single captured instance.
let active: VimEditorActions | null = null
let exCommandsRegistered = false

type VimExParams = { args?: string[]; argString?: string }
type VimExApi = {
  defineEx: (
    name: string,
    shorthand: string,
    handler: (ctx: unknown, params: VimExParams) => void
  ) => void
}

/**
 * Apply one `:set` token (e.g. `nowrap`, `number`, `tabstop=4`) to the Monaco editor. Monaco has no
 * terminal-style paste-mangling to disable, so `:set paste`/`nopaste` and any unrecognized option
 * are accepted as no-ops rather than erroring.
 */
function applySetOption(ed: editor.IStandaloneCodeEditor, token: string): void {
  const [rawName, rawValue] = token.split('=')
  const name = rawName.trim()
  const size = Number.parseInt(rawValue ?? '', 10)
  const hasSize = Number.isFinite(size) && size > 0
  switch (name) {
    case 'wrap':
      ed.updateOptions({ wordWrap: 'on' })
      break
    case 'nowrap':
      ed.updateOptions({ wordWrap: 'off' })
      break
    case 'number':
    case 'nu':
      ed.updateOptions({ lineNumbers: 'on' })
      break
    case 'nonumber':
    case 'nonu':
      ed.updateOptions({ lineNumbers: 'off' })
      break
    case 'tabstop':
    case 'ts':
      if (hasSize) {
        ed.getModel()?.updateOptions({ tabSize: size })
      }
      break
    case 'shiftwidth':
    case 'sw':
      if (hasSize) {
        ed.getModel()?.updateOptions({ indentSize: size })
      }
      break
    case 'expandtab':
    case 'et':
      ed.getModel()?.updateOptions({ insertSpaces: true })
      break
    case 'noexpandtab':
    case 'noet':
      ed.getModel()?.updateOptions({ insertSpaces: false })
      break
    default:
      break
  }
}

/** Register `:w`/`:q`/`:q!`/`:wq`/`:x`/`:set` once on monaco-vim's process-global Vim singleton. */
function ensureExCommands(vimMode: unknown): void {
  if (exCommandsRegistered) {
    return
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: monaco-vim 0.4.4 attaches its Vim engine (carrying defineEx) as a runtime-only `.Vim` property on the exported adapter, absent from the package's published types; the `if (!vimApi)` guard below tolerates its absence.
  const vimApi = (vimMode as { Vim?: VimExApi }).Vim
  if (!vimApi) {
    return
  }
  exCommandsRegistered = true
  // Why: defer close so monaco-vim finishes dispatching the Ex command before the editor (and this
  // adapter) unmounts; capture the invoking editor so a focus change in the same tick can't
  // redirect the close to another editor.
  const closeNow = (): void => {
    const target = active
    queueMicrotask(() => target?.onClose())
  }
  // Why: close only after the save resolves — Orca's save is async, so closing immediately would
  // tear the model down mid-write and drop the file. A failed or rejected write keeps the buffer open.
  const writeThenClose = (): void => {
    const target = active
    if (!target) {
      return
    }
    void (async () => {
      try {
        if ((await target.onWrite()) === false) {
          return
        }
      } catch {
        return
      }
      if (!target.isDirty()) {
        target.onClose()
      }
    })()
  }
  vimApi.defineEx('write', 'w', () => active?.onWrite())
  // monaco-vim leaves the trailing `!` in `argString`.
  vimApi.defineEx('quit', 'q', (_ctx, params) => {
    const forced = (params.argString ?? '').trim().startsWith('!')
    if (!forced && active?.isDirty()) {
      // Thrown so monaco-vim surfaces it on the Vim status line, mirroring Vim's E37.
      throw new Error('No write since last change (add ! to override)')
    }
    closeNow()
  })
  vimApi.defineEx('wq', 'wq', writeThenClose)
  vimApi.defineEx('xit', 'x', writeThenClose)
  vimApi.defineEx('set', 'se', (_ctx, params) => {
    const ed = active?.editor
    if (!ed) {
      return
    }
    const tokens = params.args?.length
      ? params.args
      : (params.argString ?? '').split(/\s+/).filter(Boolean)
    for (const token of tokens) {
      applySetOption(ed, token)
    }
  })
}

export function bindVimExActions(
  editor: editor.IStandaloneCodeEditor,
  actions: Omit<VimEditorActions, 'editor'>,
  vimMode: unknown
): () => void {
  ensureExCommands(vimMode)
  const target = { editor, ...actions }
  if (editor.hasTextFocus()) {
    active = target
  }
  const focus = editor.onDidFocusEditorText(() => {
    active = target
  })
  const blur = editor.onDidBlurEditorText(() => {
    if (active === target) {
      active = null
    }
  })
  return () => {
    focus.dispose()
    blur.dispose()
    if (active === target) {
      active = null
    }
  }
}
