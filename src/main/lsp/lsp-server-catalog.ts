import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'
import type { JavaLanguageServer } from '../../shared/lsp-types'

export type LspServerDescriptor = {
  serverId: string
  command: string
  args: readonly string[]
  initializeTimeoutMs?: number
}

type LspServerCatalogEntry = {
  languages: readonly string[]
  /** Tried in order; the first command found on PATH wins. */
  candidates: readonly LspServerDescriptor[]
}

const JAVA_SERVER_DESCRIPTORS: Record<JavaLanguageServer, LspServerDescriptor> = {
  jdtls: { serverId: 'jdtls', command: 'jdtls', args: [], initializeTimeoutMs: 60_000 },
  lathe: {
    serverId: 'lathe',
    command: process.platform === 'win32' ? 'lathe-launcher.cmd' : 'lathe-launcher.sh',
    args: [],
    initializeTimeoutMs: 60_000
  },
  'metals-v2': {
    serverId: 'metals-v2',
    command: 'metals-v2',
    args: [],
    initializeTimeoutMs: 60_000
  },
  'intellij-server': {
    serverId: 'intellij-server',
    command: 'intellij-server',
    args: ['--stdio', '--data-sharing=none'],
    initializeTimeoutMs: 120_000
  }
}

/** Servers Orca knows how to drive. Nothing is bundled: a server is used only
 *  when the user already has its binary on PATH. */
export const LSP_SERVER_CATALOG: readonly LspServerCatalogEntry[] = [
  {
    languages: ['typescript', 'javascript'],
    candidates: [
      // Why: tsgo (native TypeScript 7 / @typescript/native-preview) is the
      // fast path and the only server that works in tsserver-less TS7 repos.
      { serverId: 'tsgo', command: 'tsgo', args: ['--lsp', '--stdio'] },
      {
        serverId: 'typescript-language-server',
        command: 'typescript-language-server',
        args: ['--stdio']
      }
    ]
  },
  {
    languages: ['python'],
    candidates: [{ serverId: 'pyright', command: 'pyright-langserver', args: ['--stdio'] }]
  },
  { languages: ['go'], candidates: [{ serverId: 'gopls', command: 'gopls', args: [] }] },
  {
    languages: ['rust'],
    candidates: [{ serverId: 'rust-analyzer', command: 'rust-analyzer', args: [] }]
  }
]

// Resolve the executable before setting the child cwd to avoid project-local PATH shadowing.
const commands = new Map<string, Promise<string | null>>()
const resolveInstalledCommand = (command: string): Promise<string | null> =>
  resolveCommandOnLocalPath(command, { cwd: '' })

export async function resolveLspServerForLanguage(
  languageId: string,
  resolveCommand = resolveInstalledCommand,
  javaLanguageServer: JavaLanguageServer = 'jdtls'
): Promise<LspServerDescriptor | null> {
  const candidates =
    languageId === 'java'
      ? [JAVA_SERVER_DESCRIPTORS[javaLanguageServer]]
      : LSP_SERVER_CATALOG.find((entry) => entry.languages.includes(languageId))?.candidates
  for (const descriptor of candidates ?? []) {
    let resolved = commands.get(descriptor.command)
    if (!resolved) {
      resolved = resolveCommand(descriptor.command).catch(() => null)
      commands.set(descriptor.command, resolved)
    }
    const command = await resolved
    if (command) {
      return { ...descriptor, command }
    }
  }
  return null
}

/** Monaco has no react language ids (.tsx shares 'typescript'), but LSP servers
 *  key script kind off the didOpen languageId — tsserver parses a 'typescript'
 *  .tsx as plain TS and errors on every JSX element. */
export function toLspDocumentLanguageId(languageId: string, filePath: string): string {
  if (languageId === 'typescript' && /\.tsx$/i.test(filePath)) {
    return 'typescriptreact'
  }
  if (languageId === 'javascript' && /\.jsx$/i.test(filePath)) {
    return 'javascriptreact'
  }
  return languageId
}
