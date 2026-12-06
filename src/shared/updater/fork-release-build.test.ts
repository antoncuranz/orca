import { describe, expect, it } from 'vitest'
import { isForkReleaseBuild } from './fork-release-build'

describe('isForkReleaseBuild', () => {
  it('recognizes fork release versions', () => {
    expect(isForkReleaseBuild('1.4.281-fork.4')).toBe(true)
    expect(isForkReleaseBuild('2.0.0-fork.1')).toBe(true)
  })

  it('rejects upstream and local build versions', () => {
    expect(isForkReleaseBuild('1.4.290')).toBe(false)
    expect(isForkReleaseBuild('1.4.290-rc.2')).toBe(false)
    expect(isForkReleaseBuild('1.4.281-hourly.20260819010203')).toBe(false)
    expect(isForkReleaseBuild('1.4.281-adhoc.20261128112233')).toBe(false)
    expect(isForkReleaseBuild('1.4.281-local.1770000000.879c65fd7a')).toBe(false)
  })
})
