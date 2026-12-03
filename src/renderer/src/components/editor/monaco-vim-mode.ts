import type { editor } from 'monaco-editor'

import { useEffect, type RefObject } from 'react'
import { useAppStore } from '@/store'

type VimModeController = { dispose: () => void }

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

/**
 * Enable Vim keybindings on a Monaco editor, writing mode/keystroke feedback into
 * `statusBarNode`. Ex commands route to this editor while it holds focus: `:w`/`:wq`/`:x` run
 * `actions.onWrite`; `:q` closes via `actions.onClose` only when `actions.isDirty()` is false, `:q!`
 * closes regardless, and `:wq`/`:x` close only after the write resolves; and `:set` adjusts the editor.
 * monaco-vim is imported lazily so merely loading the editor (in tests, or for users on the default
 * keymap) never pulls in the adapter or its deep monaco-editor imports.
 */
async function installMonacoVimMode(
  editorInstance: editor.IStandaloneCodeEditor,
  statusBarNode: HTMLElement,
  actions: VimEditorActions,
  signal: AbortSignal
): Promise<VimModeController | undefined> {
  const { initVimMode, VimMode } = await import('monaco-vim')
  if (signal.aborted) {
    return
  }
  ensureExCommands(VimMode)
  const vim = initVimMode(editorInstance, statusBarNode)
  // Why: only claim the shared handlers if this editor already has focus; otherwise let
  // onDidFocusEditorText claim them on focus, so mounting an unfocused split/tab editor can't
  // hijack `:w`/`:q` from the currently focused one.
  if (editorInstance.hasTextFocus()) {
    active = actions
  }
  const focusSub = editorInstance.onDidFocusEditorText(() => {
    active = actions
  })
  let disposed = false
  return {
    dispose: (): void => {
      if (disposed) {
        return
      }
      disposed = true
      focusSub.dispose()
      if (active === actions) {
        active = null
      }
      vim.dispose()
    }
  }
}

export function useMonacoVimMode(
  codeEditor: editor.IStandaloneCodeEditor | null,
  statusRef: RefObject<HTMLDivElement | null>,
  fileId: string,
  callbacks: RefObject<{ onSave: (content: string) => void | Promise<boolean> }>
): void {
  useEffect(() => {
    const statusNode = statusRef.current
    if (!codeEditor || !statusNode) {
      return
    }

    const lifetime = new AbortController()
    let controller: VimModeController | undefined
    void installMonacoVimMode(
      codeEditor,
      statusNode,
      {
        editor: codeEditor,
        onWrite: () => callbacks.current.onSave(codeEditor.getValue()),
        onClose: () => useAppStore.getState().closeFile(fileId),
        isDirty: () =>
          useAppStore.getState().openFiles.find((file) => file.id === fileId)?.isDirty === true
      },
      lifetime.signal
    )
      .then((installed) => {
        if (lifetime.signal.aborted) {
          installed?.dispose()
        } else {
          controller = installed
        }
      })
      .catch((error) => {
        console.error('Failed to enable Vim keybindings', error)
      })

    return () => {
      lifetime.abort()
      controller?.dispose()
    }
  }, [callbacks, codeEditor, fileId, statusRef])
}
