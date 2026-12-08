import { profilePreferencesContext } from './preferences-context'
import { getUIUpdateOperations, getFeatureInteractionOperations } from './preferences-ui-operations'
import { notifyPreferencesSettingsChanged } from './preferences-settings-notify'
import { notifyPreferencesUIChanged } from './preferences-ui-notify'
import type { OnboardingProgress } from '../../../../shared/orca-profiles/persisted-ui-state-types'
import { normalizeFeatureTipIds } from '../../../../shared/feature-education/feature-tips'
import { DEFAULT_STATUS_BAR_ITEMS } from '../../../../shared/status-bar/status-bar-defaults'
import type { StatusBarItem } from '../../../../shared/ui-chrome/ui-chrome-types'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { OnboardingChecklistState } from '../../../../shared/onboarding/onboarding-state-types'
import type { PersistedState } from '../../../../shared/orca-profiles/persisted-state-types'
import { getDefaultOnboardingState } from '../../../../shared/onboarding/onboarding-defaults'
import type { FeatureInteractionId } from '../../../../shared/feature-education/interactions/feature-interaction-catalog'
import {
  chatUiLaunchTipVariant,
  parseChatUiLaunchTipAudience,
  type ChatUiLaunchTipVariant
} from '../../../../shared/feature-education/chat-ui-launch-tip-audience'
import { updateSettings as updateSettingsOperation } from '../../applying-settings/settings-update'
import { getPersistedUI } from '../../applying-settings/ui-state-read'
import { updatePersistedUI } from '../../applying-settings/ui-state-update'
import { recordFeatureInteraction as recordFeatureInteractionOperation } from '../../applying-settings/feature-interaction-recording'

import type { StoreRuntimeState } from '../store-runtime-state'
import {
  setPreferencesGitHubCache,
  onPreferencesGitHubCacheWritten
} from './preferences-github-cache'
import type { WriteSchedulingOperations } from '../profile-writing/write-scheduling'
import { scheduleSave } from '../profile-writing/write-scheduling'
import {
  recordSwitchWrites,
  createSettingsFlushRollback,
  type SwitchWrites
} from './settings-flush-rollback'
import { bumpLocalWorktreeScanGeneration } from '../../../workspaces/catalog/local-worktree-scan-generation'
import {
  applyManagedSettings,
  filterManagedUpdates,
  restoreManagedSettings,
  type ManagedSettings
} from './managed-settings'

type ProfilePreferencesRuntime = Pick<
  StoreRuntimeState,
  | 'activeViewPreference'
  | 'dataFile'
  | 'githubCacheDirty'
  | 'githubCachePersistedAt'
  | 'githubCacheLegacyFileHash'
  | 'githubCachePersistenceDisabled'
  | 'githubCachePersistTimer'
  | 'githubCacheRetryDelayMs'
  | 'githubCacheWriteListeners'
  | 'profileMaintenancePending'
  | 'quitFlushStarted'
  | 'writesFrozen'
  | 'protectedSecrets'
  | 'runDurableMutation'
  | 'settingsChangeListeners'
  | 'state'
  | 'uiChangeListeners'
>

type ProfilePreferencesContext = {
  runtime: ProfilePreferencesRuntime
  scheduling: WriteSchedulingOperations
  switchWrites: SwitchWrites
  managed: Partial<ManagedSettings>
}

export class ProfilePreferences {
  readonly [profilePreferencesContext]: ProfilePreferencesContext

  constructor(
    runtime: ProfilePreferencesRuntime,
    scheduling: WriteSchedulingOperations,
    managed: Partial<ManagedSettings>
  ) {
    this[profilePreferencesContext] = {
      runtime,
      scheduling,
      switchWrites: {},
      managed
    }
  }

  getSettings(): GlobalSettings {
    const { runtime, managed } = this[profilePreferencesContext]
    return applyManagedSettings(runtime.state.settings, managed)
  }

  onSettingsChanged(
    listener: (
      updates: Partial<GlobalSettings>,
      settings: GlobalSettings,
      originWebContentsId?: number
    ) => void
  ): () => void {
    const listeners = this[profilePreferencesContext].runtime.settingsChangeListeners
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  onUIChanged(listener: (ui: PersistedState['ui']) => void): () => void {
    const listeners = this[profilePreferencesContext].runtime.uiChangeListeners
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  updateSettings(
    updates: Partial<GlobalSettings>,
    options: { notifyListeners?: boolean; originWebContentsId?: number } = {}
  ): GlobalSettings {
    const { runtime, scheduling, switchWrites, managed } = this[profilePreferencesContext]
    const ui = runtime.state.ui
    updateSettingsOperation(
      {
        state: runtime.state,
        bumpLocalWorktreeScanGeneration,
        preserveManagedSettings: (current, previous) =>
          restoreManagedSettings(current, previous, managed),
        removeRetainedBlob: (slot) => runtime.protectedSecrets.removeRetainedBlob(slot),
        scheduleSave: () => {
          recordSwitchWrites(switchWrites, updates)
          scheduleSave(scheduling, ui === runtime.state.ui ? ['settings'] : ['settings', 'ui'])
        },
        notifySettingsChanged: (changed, originWebContentsId) =>
          notifySettingsChanged(this, changed, originWebContentsId)
      },
      filterManagedUpdates(updates, managed, runtime.state.settings),
      options
    )
    return this.getSettings()
  }

  async updateSettingsAndFlush(
    updates: Partial<GlobalSettings>,
    options: {
      notifyListeners?: boolean
      originWebContentsId?: number
      shouldUpdate?: (current: GlobalSettings) => boolean
    } = {}
  ): Promise<GlobalSettings> {
    const { runtime, switchWrites } = this[profilePreferencesContext]
    let changed: [string, unknown][] = []
    const enablingRail =
      updates.experimentalAppRail === true && updates.experimentalActivityCenter === true
    const publishLiveChanges = (originWebContentsId?: number): void => {
      if (options.notifyListeners && changed.length) {
        const live = new Map(Object.entries(runtime.state.settings))
        const matches = changed.filter(([key, value]) => Object.is(live.get(key), value))
        if (matches.length) {
          notifySettingsChanged(this, Object.fromEntries(matches), originWebContentsId)
        }
      }
    }
    await runtime.runDurableMutation(() => {
      const previous = runtime.state.settings
      if (options.shouldUpdate && !options.shouldUpdate(previous)) {
        return { value: undefined, persist: false }
      }
      this.updateSettings(updates)
      const next = runtime.state.settings
      const previousEntries = new Map(Object.entries(previous))
      const updateKeys = new Set(Object.keys(updates))
      changed = Object.entries(next).filter(
        ([key, value]) => updateKeys.has(key) && !Object.is(previousEntries.get(key), value)
      )
      const rollback = createSettingsFlushRollback(runtime, switchWrites, previous, next, updates)
      // Never let a later unrelated flush persist an unconfirmed choice.
      return {
        value: undefined,
        writtenHostIds: [],
        rollback: () => {
          rollback()
          // A later matching edit looked unchanged against the tentative settings.
          if (enablingRail) {
            try {
              publishLiveChanges()
            } catch (error) {
              console.error('[preferences] Settings rollback listener failed:', error)
            }
          }
        },
        rollbackOnIndeterminate: 'agentCliUpdateMode' in updates || enablingRail
      }
    })
    publishLiveChanges(options.originWebContentsId)
    return this.getSettings()
  }

  getFeatureTipsSeenIds(): string[] {
    return normalizeFeatureTipIds(
      this[profilePreferencesContext].runtime.state.ui?.featureTipsSeenIds
    )
  }

  isStatusBarItemEnabled(item: StatusBarItem): boolean {
    const items = this[profilePreferencesContext].runtime.state.ui?.statusBarItems
    return (items ?? DEFAULT_STATUS_BAR_ITEMS).includes(item)
  }

  getReleaseChannelOverride(): PersistedState['ui']['releaseChannelOverride'] {
    return this[profilePreferencesContext].runtime.state.ui?.releaseChannelOverride
  }

  getOnboardingProgress(): OnboardingProgress {
    return this[profilePreferencesContext].runtime.state.ui ?? {}
  }

  saveStarNagCleanAgentRuns(runs: number): void {
    // Main-only accounting must not broadcast the whole UI snapshot to every window.
    const { runtime, scheduling } = this[profilePreferencesContext]
    runtime.state.ui = { ...runtime.state.ui, starNagCleanAgentRuns: runs }
    scheduleSave(scheduling, ['ui'])
  }

  getUI(): PersistedState['ui'] {
    return getPersistedUI(
      this[profilePreferencesContext].runtime.state,
      this[profilePreferencesContext].runtime.activeViewPreference.get()
    )
  }

  updateUI(updates: Partial<PersistedState['ui']>): void {
    updatePersistedUI(
      getUIUpdateOperations(this, () => notifyUIChanged(this)),
      updates
    )
  }

  recordFeatureInteraction(id: FeatureInteractionId): PersistedState['ui'] {
    return recordFeatureInteractionOperation(
      getFeatureInteractionOperations(this, () => notifyUIChanged(this)),
      id
    )
  }

  getOnboarding(): PersistedState['onboarding'] {
    const defaults = getDefaultOnboardingState()
    return {
      ...defaults,
      ...this[profilePreferencesContext].runtime.state.onboarding,
      checklist: {
        ...defaults.checklist,
        ...this[profilePreferencesContext].runtime.state.onboarding?.checklist
      }
    }
  }

  updateOnboarding(
    updates: Partial<Omit<PersistedState['onboarding'], 'checklist'>> & {
      checklist?: Partial<OnboardingChecklistState>
    }
  ): PersistedState['onboarding'] {
    const current = this.getOnboarding()
    const { runtime, scheduling } = this[profilePreferencesContext]
    runtime.state.onboarding = {
      ...current,
      ...updates,
      checklist: {
        ...current.checklist,
        ...updates.checklist
      }
    }
    const ui = runtime.state.ui
    // Why: reopening onboarding restarts the settle wait, so launches before the replay must not count.
    if (
      updates.closedAt === null &&
      ui?.onboardingSettled === false &&
      ui.launchesSinceOnboardingClosed
    ) {
      runtime.state.ui = { ...ui, launchesSinceOnboardingClosed: 0 }
      scheduleSave(scheduling, ['onboarding', 'ui'])
    } else {
      scheduleSave(scheduling, ['onboarding'])
    }
    return this.getOnboarding()
  }

  getChatUiLaunchTipVariant(): ChatUiLaunchTipVariant {
    return chatUiLaunchTipVariant(
      parseChatUiLaunchTipAudience(
        this[profilePreferencesContext].runtime.state.chatUiLaunchTipAudience
      )
    )
  }

  getGitHubCache(): PersistedState['githubCache'] {
    return this[profilePreferencesContext].runtime.state.githubCache
  }

  setGitHubCache(cache: PersistedState['githubCache']): void {
    setPreferencesGitHubCache(this[profilePreferencesContext].runtime, cache)
  }

  onGitHubCacheWritten(listener: () => void): () => void {
    return onPreferencesGitHubCacheWritten(this[profilePreferencesContext].runtime, listener)
  }
}

export function notifySettingsChanged(
  owner: ProfilePreferences,
  updates: Partial<GlobalSettings>,
  originWebContentsId?: number
): void {
  const { runtime, managed } = owner[profilePreferencesContext]
  notifyPreferencesSettingsChanged(
    runtime.settingsChangeListeners,
    owner.getSettings(),
    managed,
    updates,
    originWebContentsId
  )
}

export function notifyUIChanged(owner: ProfilePreferences): void {
  notifyPreferencesUIChanged(owner[profilePreferencesContext].runtime.uiChangeListeners, () =>
    owner.getUI()
  )
}
