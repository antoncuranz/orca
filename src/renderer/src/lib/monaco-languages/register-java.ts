import type * as Monaco from 'monaco-editor'
function mapJavaTokenScopes(scopes: readonly string[]): string {
  for (let index = scopes.length - 1; index >= 0; index--) {
    const scope = scopes[index]
    if (
      scope === 'storage.type.annotation.java' ||
      scope === 'punctuation.definition.annotation.java'
    ) {
      return 'annotation.java'
    }
    if (/^(?:entity\.name\.type|entity\.other\.inherited-class|storage\.type)\./.test(scope)) {
      return 'type.java'
    }
    if (scope === 'entity.name.function.java') {
      return 'function.java'
    }
    if (scope.startsWith('constant.numeric.')) {
      return 'number.java'
    }
    if (/^(?:storage\.modifier\.|keyword\.operator\.instanceof\.)/.test(scope)) {
      return 'keyword.java'
    }
    if (/^keyword\.control\.(?!ternary\.)/.test(scope)) {
      return 'keyword.flow.java'
    }
    if (scope.startsWith('keyword.operator.')) {
      return 'operator.java'
    }
    if (/^(?:comment|string|keyword|constant|variable|invalid)\./.test(scope)) {
      return scope
    }
  }
  return 'source.java'
}

export function registerJavaLanguage(monaco: Pick<typeof Monaco, 'languages'>): void {
  monaco.languages.registerTokensProviderFactory('java', {
    create: async () => {
      try {
        const [{ createTextMateTokensProvider }, { default: grammars }] = await Promise.all([
          import('./textmate-token-provider'),
          import('shiki/langs/java.mjs')
        ])
        return await createTextMateTokensProvider({
          loadGrammar: async () => grammars[0],
          mapTokenScopes: mapJavaTokenScopes
        })
      } catch {
        const { language } = await import('monaco-editor/esm/vs/basic-languages/java/java.js')
        return language
      }
    }
  })
}
