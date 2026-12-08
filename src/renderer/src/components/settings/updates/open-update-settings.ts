import { useAppStore } from '@/store'

export const UPDATE_SETTINGS_SECTION_ID = 'general-app-updates'

export function openUpdateSettings(): void {
  const { openSettingsPage, openSettingsTarget } = useAppStore.getState()
  openSettingsTarget({ pane: 'general', repoId: null, sectionId: UPDATE_SETTINGS_SECTION_ID })
  openSettingsPage()
}
