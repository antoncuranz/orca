import { describe, expect, it } from 'vitest'
import { filterManagedUpdates, parseManagedSettings } from './managed-settings'

describe('managed settings', () => {
  it('accepts only supported settings with valid values', () => {
    expect(
      parseManagedSettings('{"automaticUpdates":false,"pluginUpdatePolicy":"manual"}')
    ).toEqual({
      automaticUpdates: false,
      pluginUpdatePolicy: 'manual'
    })
    for (const input of [
      'null',
      '[]',
      '{"automaticUpdates":"false"}',
      '{"pluginUpdatePolicy":"never"}',
      '{"other":true}',
      '{'
    ]) {
      expect(() => parseManagedSettings(input)).toThrow()
    }
  })

  it('protects managed values without blocking other updates', () => {
    const managed = { automaticUpdates: false, pluginUpdatePolicy: 'manual' as const }
    expect(filterManagedUpdates({ automaticUpdates: false, theme: 'dark' }, managed)).toEqual({
      theme: 'dark'
    })
    expect(() => filterManagedUpdates({ automaticUpdates: true }, managed)).toThrow()
    expect(() => filterManagedUpdates({ pluginUpdatePolicy: 'auto' }, managed)).toThrow()
    expect(filterManagedUpdates({ automaticUpdates: true }, {})).toEqual({ automaticUpdates: true })
  })
})
