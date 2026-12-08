import { DEFAULT_JAVA_LANGUAGE_SERVER } from '../lsp-types'

export const FORK_EDITOR_DEFAULTS = {
  editorWordWrap: true,
  editorKeybindings: 'default',
  javaLanguageServer: DEFAULT_JAVA_LANGUAGE_SERVER
} as const
