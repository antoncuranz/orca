import { describe, expect, it } from 'vitest'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import {
  applyManagedSettings,
  filterManagedUpdates,
  parseManagedSettings,
  restoreManagedSettings
} from './managed-settings'

describe('managed settings', () => {
  it('merges nested values while replacing arrays and preserving the original profile', () => {
    const settings = getDefaultSettings('/home/test')
    settings.telemetry = {
      optedIn: true,
      installId: 'local-id',
      existedBeforeTelemetryRelease: false
    }
    settings.disabledTuiAgents = ['codex']
    const result = applyManagedSettings(
      settings,
      parseManagedSettings(
        '{"theme":"dark","telemetry":{"optedIn":false},"disabledTuiAgents":["opencode"]}'
      )
    )
    expect(result.theme).toBe('dark')
    expect(result.telemetry).toEqual({
      optedIn: false,
      installId: 'local-id',
      existedBeforeTelemetryRelease: false
    })
    expect(result.disabledTuiAgents).toEqual(['opencode'])
    expect(settings.telemetry?.optedIn).toBe(true)
    expect(settings.disabledTuiAgents).toEqual(['codex'])
    expect(applyManagedSettings(settings, {}).telemetry?.optedIn).toBe(true)
  })

  it('refreshes cached overlays after in-place settings changes', () => {
    const settings = getDefaultSettings('/home/test')
    settings.telemetry = {
      optedIn: true,
      installId: 'original',
      existedBeforeTelemetryRelease: false
    }
    const managed = parseManagedSettings('{"telemetry":{"optedIn":false}}')
    const first = applyManagedSettings(settings, managed)
    expect(applyManagedSettings(settings, managed)).toBe(first)
    settings.wslRuntimeRetiredNoticeRepoIds = ['drive']
    settings.telemetry.installId = 'changed'
    const next = applyManagedSettings(settings, managed)
    expect(next).not.toBe(first)
    expect(next.wslRuntimeRetiredNoticeRepoIds).toEqual(['drive'])
    expect(next.telemetry?.installId).toBe('changed')
    expect(next.telemetry?.optedIn).toBe(false)
  })

  it('preserves saved managed leaves when updating other fields and rejects conflicting writes', () => {
    const settings = getDefaultSettings('/home/test')
    settings.telemetry = {
      optedIn: true,
      installId: 'local-id',
      existedBeforeTelemetryRelease: false
    }
    const managed = { telemetry: { optedIn: false }, disabledTuiAgents: ['opencode'] }
    expect(
      filterManagedUpdates(
        {
          telemetry: { optedIn: false, installId: 'new-id', existedBeforeTelemetryRelease: false }
        },
        managed,
        settings
      ).telemetry
    ).toEqual({ optedIn: true, installId: 'new-id', existedBeforeTelemetryRelease: false })
    expect(() =>
      filterManagedUpdates(
        {
          telemetry: { optedIn: true, installId: 'local-id', existedBeforeTelemetryRelease: false }
        },
        managed,
        settings
      )
    ).toThrow('telemetry.optedIn')
    expect(() => filterManagedUpdates({ disabledTuiAgents: [] }, managed, settings)).toThrow(
      'disabledTuiAgents'
    )
    expect(filterManagedUpdates({ theme: 'dark' }, managed, settings)).toEqual({ theme: 'dark' })
  })

  it('rejects invalid JSON, non-object roots and unsafe property names', () => {
    for (const input of [
      'null',
      '[]',
      '{',
      '{"__proto__":{}}',
      '{"settings":{"constructor":1}}',
      '{"managedSettings":[]}'
    ]) {
      expect(() => parseManagedSettings(input)).toThrow()
    }
    expect(parseManagedSettings('{"futureSetting":{"newField":true}}')).toEqual({
      futureSetting: { newField: true }
    })
  })

  it('restores managed saved fields after side-effect writes', () => {
    const previous = getDefaultSettings('/home/test')
    previous.telemetry = {
      optedIn: true,
      installId: 'local-id',
      existedBeforeTelemetryRelease: false
    }
    const changed = {
      ...previous,
      theme: 'dark' as const,
      telemetry: { ...previous.telemetry, optedIn: false, installId: 'new-id' }
    }
    const result = restoreManagedSettings(changed, previous, { telemetry: { optedIn: false } })
    expect(result.telemetry).toEqual({
      optedIn: true,
      installId: 'new-id',
      existedBeforeTelemetryRelease: false
    })
    expect(result.theme).toBe('dark')
  })
})
