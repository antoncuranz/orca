import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import { resolveManagedUpdatesForListeners, type ManagedSettings } from './managed-settings'

export function notifyPreferencesSettingsChanged(
  listeners: Set<
    (
      updates: Partial<GlobalSettings>,
      settings: GlobalSettings,
      originWebContentsId?: number
    ) => void
  >,
  effective: GlobalSettings,
  managed: Partial<ManagedSettings>,
  updates: Partial<GlobalSettings>,
  originWebContentsId?: number
): void {
  const effectiveUpdates = resolveManagedUpdatesForListeners(updates, effective, managed)
  for (const listener of listeners) {
    listener(effectiveUpdates, effective, originWebContentsId)
  }
}
