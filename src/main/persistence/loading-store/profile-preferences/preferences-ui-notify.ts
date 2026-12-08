import type { PersistedState } from '../../../../shared/orca-profiles/persisted-state-types'

export function notifyPreferencesUIChanged(
  listeners: Set<(ui: PersistedState['ui']) => void>,
  getUI: () => PersistedState['ui']
): void {
  if (listeners.size === 0) {
    return
  }
  const ui = getUI()
  for (const listener of listeners) {
    try {
      listener(ui)
    } catch (error) {
      console.error('[preferences] UI change listener failed:', error)
    }
  }
}
