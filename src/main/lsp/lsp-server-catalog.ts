import { resolveCommandOnLocalPath } from '../ipc/command-path/command-path-resolver'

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
  },
  {
    languages: ['java'],
    candidates: [{ serverId: 'jdtls', command: 'jdtls', args: [], initializeTimeoutMs: 60_000 }]
  }
]

// Resolve the executable before setting the child cwd to avoid project-local PATH shadowing.
const commands = new Map<string, Promise<string | null>>()
const resolveInstalledCommand = (command: string): Promise<string | null> =>
  resolveCommandOnLocalPath(command, { cwd: '' })

export async function resolveLspServerForLanguage(
  languageId: string,
  resolveCommand = resolveInstalledCommand
): Promise<LspServerDescriptor | null> {
  const entry = LSP_SERVER_CATALOG.find((candidate) => candidate.languages.includes(languageId))
  if (!entry) {
    return null
  }
  for (const descriptor of entry.candidates) {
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
