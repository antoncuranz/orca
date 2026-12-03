import { translate } from '@/i18n/i18n'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  JAVA_LANGUAGE_SERVERS,
  normalizeJavaLanguageServer,
  type JavaLanguageServer
} from '../../../../../shared/lsp-types'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { Label } from '../../ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { GENERAL_SETTING_ANCHORS } from '../general/general-setting-anchors'
import { translateSearchKeyword } from '../search/settings-search-keywords'
import { SearchableSetting } from '../section-layout/SearchableSetting'

const serverLabels: Record<JavaLanguageServer, string> = {
  jdtls: 'Eclipse JDT LS',
  lathe: 'Lathe',
  'metals-v2': 'Metals v2',
  'intellij-server': 'IntelliJ IDEA'
}

export function getJavaLanguageServerSearchEntry(t: Translate = translate) {
  return {
    title: t('settings.javaLanguageServer.title', 'Java language server'),
    description: t(
      'settings.javaLanguageServer.description',
      'For Java files in local workspaces. Restart Orca to apply changes.'
    ),
    keywords: translateSearchKeyword(
      'settings.javaLanguageServer.keywords',
      'java lsp jdtls lathe metals intellij jetbrains',
      undefined,
      t
    )
  }
}

export function JavaLanguageServerSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const entry = getJavaLanguageServerSearchEntry(t)
  const server = normalizeJavaLanguageServer(settings.javaLanguageServer)
  const setup = {
    jdtls: t('settings.javaLanguageServer.jdtlsSetup', 'Install jdtls on Orca’s PATH.'),
    lathe: t(
      'settings.javaLanguageServer.latheSetup',
      'Set up Lathe in your build and add its installed launcher directory to Orca’s PATH.'
    ),
    'metals-v2': t(
      'settings.javaLanguageServer.metalsSetup',
      'Install a Metals v2 launcher named metals-v2 on Orca’s PATH.'
    ),
    'intellij-server': t(
      'settings.javaLanguageServer.intellijSetup',
      'Add intellij-server to Orca’s PATH after accepting JetBrains’ license terms and activating the server.'
    )
  }
  const controlId = `${GENERAL_SETTING_ANCHORS.javaLanguageServer}-select`

  return (
    <SearchableSetting
      id={GENERAL_SETTING_ANCHORS.javaLanguageServer}
      {...entry}
      className="flex items-start justify-between gap-4 py-3"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label htmlFor={controlId}>{entry.title}</Label>
        <p id={`${controlId}-description`} className="text-settings-detail text-muted-foreground">
          {entry.description} {setup[server]}
        </p>
      </div>
      <Select
        value={server}
        onValueChange={(value) =>
          updateSettings({ javaLanguageServer: normalizeJavaLanguageServer(value) })
        }
      >
        <SelectTrigger
          id={controlId}
          aria-describedby={`${controlId}-description`}
          size="xs"
          className="shrink-0"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {JAVA_LANGUAGE_SERVERS.map((id) => (
            <SelectItem key={id} value={id}>
              {serverLabels[id]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </SearchableSetting>
  )
}
