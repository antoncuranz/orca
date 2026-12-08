import type { UIUpdateOperations } from '../../applying-settings/ui-state-update'
import type { FeatureInteractionOperations } from '../../applying-settings/feature-interaction-recording'
import { scheduleSave } from '../profile-writing/write-scheduling'
import { profilePreferencesContext } from './preferences-context'
import type { ProfilePreferences } from './profile-preferences'

export function getUIUpdateOperations(
  owner: ProfilePreferences,
  notifyUIChanged: () => void
): UIUpdateOperations {
  const { runtime, scheduling } = owner[profilePreferencesContext]
  return {
    state: runtime.state,
    removeRetainedBlob: (slot) => runtime.protectedSecrets.removeRetainedBlob(slot),
    setActiveView: (activeView) => runtime.activeViewPreference.set(activeView),
    getUI: () => owner.getUI(),
    scheduleSave: () => scheduleSave(scheduling, ['ui']),
    notifyUIChanged
  }
}

export function getFeatureInteractionOperations(
  owner: ProfilePreferences,
  notifyUIChanged: () => void
): FeatureInteractionOperations {
  const { runtime, scheduling } = owner[profilePreferencesContext]
  return {
    state: runtime.state,
    scheduleSave: (domains) => scheduleSave(scheduling, domains),
    notifyUIChanged,
    getUI: () => owner.getUI()
  }
}
