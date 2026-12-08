import type { Store } from '../persistence/loading-store/store'
import { registerLazyIpcHandleGroup } from './lazy-ipc-handle-group'

export function registerLazyLspHandlers(store: Store): void {
  registerLazyIpcHandleGroup(
    ['lsp:openDocument', 'lsp:changeDocument', 'lsp:closeDocument', 'lsp:request'],
    async (ipc) => {
      const { registerLspHandlers } = await import('./lsp')
      registerLspHandlers(store, ipc)
    }
  )
}
