import { useContext, useImperativeHandle, useEffectEvent, useLayoutEffect, useRef } from 'react'
import type { editor } from 'monaco-editor'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getModelText } from '../model-lifetime/buffer-text/monaco-model-file-text'
import { VimCheatsheet } from '../VimCheatsheet'
import { useAppStore } from '@/store'
import { EditableMonacoContext } from './editable-monaco-context'

const loadVim = () => import('./attach-vim')

export function VimStatusBar({
  editor,
  onSave,
  getFileText,
  fileId
}: {
  editor: editor.IStandaloneCodeEditor
  onSave: (content: string) => void | Promise<boolean>
  fileId?: string
  /** The file text `:w` saves, as Ctrl+S reads it; defaults to the editor model's text. */
  getFileText?: () => string
}): React.JSX.Element | null {
  const registerEditor = useContext(EditableMonacoContext)?.registerEditor
  useImperativeHandle(registerEditor, () => editor, [editor])
  const enabled = useAppStoreKey('settings', (settings) => settings?.editorKeybindings === 'vim')
  const statusRef = useRef<HTMLDivElement>(null)
  const save = useEffectEvent(() => {
    const model = editor.getModel()
    if (model) {
      return onSave(getFileText ? getFileText() : getModelText(model))
    }
  })

  useLayoutEffect(() => {
    const status = statusRef.current
    if (!enabled || !status) {
      return
    }
    let disposed = false
    let detach: (() => void) | undefined
    void loadVim()
      .then(({ attachVim }) => {
        if (!disposed && editor.getModel()) {
          detach = attachVim(editor, status, () => save(), {
            onClose: () => {
              if (fileId) {
                useAppStore.getState().closeFile(fileId)
              }
            },
            isDirty: () =>
              fileId
                ? useAppStore.getState().openFiles.find((file) => file.id === fileId)?.isDirty ===
                  true
                : false
          })
        }
      })
      .catch((error) => console.error('Failed to load Vim keybindings', error))
    return () => {
      disposed = true
      detach?.()
    }
  }, [editor, enabled, fileId])

  return enabled ? (
    <div className="flex items-center border-t border-border">
      <div
        ref={statusRef}
        data-orca-vim-statusbar
        className="min-w-0 flex-1 overflow-hidden px-3 py-1 font-mono text-xs whitespace-nowrap text-muted-foreground [&>span:first-child]:mr-3 [&_input]:text-foreground [&_input]:outline-none"
      />
      {fileId && <VimCheatsheet />}
    </div>
  ) : null
}
