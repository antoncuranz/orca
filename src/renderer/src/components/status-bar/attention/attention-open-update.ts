import { useAppStore } from '@/store/index'
import type { AppState } from '@/store/types'
import { wslHostsAvailable } from '@/runtime/hosts/wsl/use-wsl-hosts-enabled'
import { requestSkillFreshnessUpdateDialog } from '../../skills/freshness/skill-freshness-update-dialog'
import type { AttentionUpdateId } from './attention-update-notices'
import { UPDATE_SETTINGS_SECTION_ID } from '../../settings/updates/open-update-settings'
import { pendingWslRuntimeUpdateHostIds } from './wsl-runtime-update-hosts'

type OpenUpdateState = Pick<
  AppState,
  | 'setUpdateCardCollapsed'
  | 'setRemoteServerUpdateDialogOpen'
  | 'openSettingsPage'
  | 'openSettingsTarget'
  | 'runtimeEnvironments'
  | 'wslHostStatuses'
  | 'wslHostServerFiles'
>

/** Opens where an update row's own actions live, as its old status item did. */
export function openAttentionUpdate(
  id: AttentionUpdateId,
  state: OpenUpdateState = useAppStore.getState(),
  available: boolean = wslHostsAvailable()
): void {
  if (id === 'app') {
    state.openSettingsTarget({
      pane: 'general',
      repoId: null,
      sectionId: UPDATE_SETTINGS_SECTION_ID
    })
    state.openSettingsPage()
  } else if (id === 'servers') {
    state.setRemoteServerUpdateDialogOpen(true)
  } else if (id === 'wsl-runtime') {
    // One host opens its own row, with Update; several open the WSL hosts list.
    const hostIds = pendingWslRuntimeUpdateHostIds(state, available)
    state.openSettingsPage()
    state.openSettingsTarget({
      pane: 'servers',
      repoId: null,
      sectionId: hostIds.length === 1 ? hostIds[0] : 'wsl-hosts'
    })
  } else {
    requestSkillFreshnessUpdateDialog()
  }
}
