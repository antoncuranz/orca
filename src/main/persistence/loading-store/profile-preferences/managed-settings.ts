import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'

export type ManagedSettings = Record<string, unknown>

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function validateKeys(value: unknown): void {
  if (Array.isArray(value)) {
    value.forEach(validateKeys)
  } else if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype' ||
        key === 'managedSettings'
      ) {
        throw new Error(`Invalid managed settings key: ${key}`)
      }
      validateKeys(child)
    }
  }
}

export function parseManagedSettings(text: string): ManagedSettings {
  const input: unknown = JSON.parse(text)
  if (!isObject(input)) {
    throw new Error('Managed settings must be an object')
  }
  validateKeys(input)
  return input
}

export async function readManagedSettings(): Promise<ManagedSettings> {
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

function overlay(base: Record<string, unknown>, managed: ManagedSettings): Record<string, unknown> {
  const result = { ...base }
  for (const [key, value] of Object.entries(managed)) {
    const previous = base[key]
    result[key] = isObject(value) && isObject(previous) ? overlay(previous, value) : value
  }
  return result
}

type EffectiveSettingsEntry = {
  snapshot: Record<string, unknown>
  managedSnapshot: Record<string, unknown>
  effective: GlobalSettings
}

const effectiveSettingsCache = new WeakMap<
  GlobalSettings,
  WeakMap<ManagedSettings, EffectiveSettingsEntry>
>()

export function applyManagedSettings(
  settings: GlobalSettings,
  managed: ManagedSettings
): GlobalSettings {
  const cached = effectiveSettingsCache.get(settings)?.get(managed)
  const keys = Object.keys(settings)
  if (
    cached &&
    keys.length === Object.keys(cached.snapshot).length &&
    keys.every((key) => Object.is(cached.snapshot[key], Reflect.get(settings, key))) &&
    Object.keys(managed).every((key) =>
      isDeepStrictEqual(cached.managedSnapshot[key], Reflect.get(settings, key))
    )
  ) {
    return cached.effective
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: overrides are user-provided settings values.
  const effective = {
    ...overlay(settings, managed),
    managedSettings: Object.keys(managed)
  } as GlobalSettings
  const entries =
    effectiveSettingsCache.get(settings) ?? new WeakMap<ManagedSettings, EffectiveSettingsEntry>()
  entries.set(managed, {
    snapshot: { ...settings },
    managedSnapshot: Object.fromEntries(
      Object.keys(managed).map((key) => [key, structuredClone(Reflect.get(settings, key))])
    ),
    effective
  })
  effectiveSettingsCache.set(settings, entries)
  return effective
}

function filterObject(
  updates: Record<string, unknown>,
  managed: ManagedSettings,
  previous: Record<string, unknown>,
  path: string
): Record<string, unknown> {
  const filtered = { ...updates }
  for (const [key, value] of Object.entries(updates)) {
    if (!Object.hasOwn(managed, key)) {
      continue
    }
    const required = managed[key]
    const name = path ? `${path}.${key}` : key
    if (isObject(required) && isObject(value)) {
      const prior = isObject(previous[key]) ? previous[key] : {}
      filtered[key] = { ...prior, ...filterObject(value, required, prior, name) }
    } else {
      if (!isDeepStrictEqual(value, required)) {
        throw new Error(`Setting ${name} is managed by configuration`)
      }
      if (Object.hasOwn(previous, key)) {
        filtered[key] = previous[key]
      } else {
        delete filtered[key]
      }
    }
  }
  return filtered
}

export function filterManagedUpdates(
  updates: Partial<GlobalSettings>,
  managed: ManagedSettings,
  previous: GlobalSettings
): Partial<GlobalSettings> {
  const filtered = filterObject(updates, managed, previous, '')
  delete filtered.managedSettings
  return filtered
}

export function resolveManagedUpdatesForListeners(
  updates: Partial<GlobalSettings>,
  effective: GlobalSettings,
  managed: ManagedSettings
): Partial<GlobalSettings> {
  const effectiveValues = new Map(Object.entries(effective))
  return Object.fromEntries(
    Object.entries(updates).map(([key, value]) => [
      key,
      Object.hasOwn(managed, key) ? effectiveValues.get(key) : value
    ])
  )
}

function restoreObject(
  current: Record<string, unknown>,
  previous: Record<string, unknown>,
  managed: ManagedSettings
): Record<string, unknown> {
  const result = { ...current }
  for (const [key, value] of Object.entries(managed)) {
    const next = current[key]
    const prior = previous[key]
    if (isObject(value) && isObject(next)) {
      const restored = restoreObject(next, isObject(prior) ? prior : {}, value)
      if (!Object.hasOwn(previous, key) && Object.keys(restored).length === 0) {
        delete result[key]
      } else {
        result[key] = restored
      }
    } else if (Object.hasOwn(previous, key)) {
      result[key] = prior
    } else {
      delete result[key]
    }
  }
  const unchanged =
    Object.keys(result).length === Object.keys(current).length &&
    Object.entries(result).every(
      ([key, value]) => Object.hasOwn(current, key) && Object.is(current[key], value)
    )
  return unchanged ? current : result
}

export function restoreManagedSettings(
  current: GlobalSettings,
  previous: GlobalSettings,
  managed: ManagedSettings
): GlobalSettings {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: restores saved fields into a complete settings object.
  return restoreObject(current, previous, managed) as GlobalSettings
}
