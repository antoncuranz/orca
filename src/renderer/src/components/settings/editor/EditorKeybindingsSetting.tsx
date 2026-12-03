import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { Label } from '../../ui/label'
import { SettingsSegmentedControl } from '../form-controls/SettingsFormControls'
import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import { translateSearchKeyword } from '../search/settings-search-keywords'

type EditorKeybindingsSettingProps = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}

export function getEditorKeybindingsSearchEntry(t: Translate = translate) {
  return {
    title: t('auto.components.settings.EditorKeybindingsSetting.78648745bc', 'Editor keybindings'),
    description: t(
      'auto.components.settings.EditorKeybindingsSetting.a30ca600ee',
      'Use Vim modal keybindings in the file editor.'
    ),
    keywords: translateSearchKeyword(
      'auto.components.settings.EditorKeybindingsSetting.keywords',
      'vim keybindings keymap modal motions',
      undefined,
      t
    )
  }
}

export function EditorKeybindingsSetting({
  settings,
  updateSettings
}: EditorKeybindingsSettingProps): React.JSX.Element {
  const t = useTranslate()
  const entry = getEditorKeybindingsSearchEntry(t)
  return (
    <SearchableSetting
      id={GENERAL_SETTING_ANCHORS.editorKeybindings}
      {...entry}
      className="flex items-center justify-between gap-4 py-3"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label>{entry.title}</Label>
        <p className="text-settings-detail text-muted-foreground">{entry.description}</p>
      </div>
      <SettingsSegmentedControl
        ariaLabel={entry.title}
        value={settings.editorKeybindings === 'vim' ? 'vim' : 'default'}
        onChange={(option) =>
          updateSettings({ editorKeybindings: option === 'vim' ? 'vim' : 'default' })
        }
        options={[
          {
            value: 'default',
            label: t('auto.components.settings.EditorKeybindingsSetting.1b23c01cc6', 'Default')
          },
          {
            value: 'vim',
            label: t('auto.components.settings.EditorKeybindingsSetting.77674e2d1e', 'Vim')
          }
        ]}
      />
    </SearchableSetting>
  )
}
