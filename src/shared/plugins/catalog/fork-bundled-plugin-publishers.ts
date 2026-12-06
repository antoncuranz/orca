import { hasOfficialPluginPublisher, splitQualifiedPluginKey } from './plugin-marketplace'

/**
 * Why: upstream trusts bundled bytes only from `stablyai`; this fork also ships its own plugin.
 * Keep in sync with the entries in `resources/plugins/launch/bundled-plugins.json`.
 */
const FORK_BUNDLED_PLUGIN_PUBLISHERS: readonly string[] = ['antoncuranz']

/** Whether the release index may ship this plugin identity from this fork's resources. */
export function isTrustedBundledPluginKey(pluginKey: string): boolean {
  if (hasOfficialPluginPublisher(pluginKey)) {
    return true
  }
  const identity = splitQualifiedPluginKey(pluginKey)
  return (
    identity !== null && FORK_BUNDLED_PLUGIN_PUBLISHERS.includes(identity.publisher.toLowerCase())
  )
}
