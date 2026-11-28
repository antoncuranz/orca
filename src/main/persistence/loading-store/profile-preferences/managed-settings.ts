import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'

type ManagedKey = 'automaticUpdates' | 'pluginUpdatePolicy'
export type ManagedSettings = Pick<GlobalSettings, ManagedKey>

export function parseManagedSettings(text: string): Partial<ManagedSettings> {
  const input: unknown = JSON.parse(text)
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Managed settings must be an object')
  }
  const result: Partial<ManagedSettings> = {}
  for (const [key, value] of Object.entries(input)) {
    if (key === 'automaticUpdates' && typeof value === 'boolean') {
      result.automaticUpdates = value
    } else if (key === 'pluginUpdatePolicy' && (value === 'auto' || value === 'manual')) {
      result.pluginUpdatePolicy = value
    } else {
      throw new Error(`Invalid managed setting: ${key}`)
    }
  }
  return result
}

export async function readManagedSettings(): Promise<Partial<ManagedSettings>> {
  const path =
    process.env.ORCA_MANAGED_SETTINGS_FILE ??
    join(homedir(), '.config', 'orca', 'managed-settings.json')
  try {
    return parseManagedSettings(await readFile(path, 'utf8'))
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      console.error(`[managed-settings] Could not load ${path}:`, error)
    }
    return {}
  }
}

export function applyManagedSettings(
  settings: GlobalSettings,
  managed: Partial<ManagedSettings>
): GlobalSettings {
  return { ...settings, ...managed, managedSettings: Object.keys(managed) }
}

export function filterManagedUpdates(
  updates: Partial<GlobalSettings>,
  managed: Partial<ManagedSettings>
): Partial<GlobalSettings> {
  const filtered = { ...updates }
  delete filtered.managedSettings
  for (const key of ['automaticUpdates', 'pluginUpdatePolicy'] as const) {
    if (!(key in managed)) {
      continue
    }
    if (key in filtered && filtered[key] !== managed[key]) {
      throw new Error(`Setting ${key} is managed by configuration`)
    }
    delete filtered[key]
  }
  return filtered
}
