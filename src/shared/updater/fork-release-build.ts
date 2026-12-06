// Fork releases (vX.Y.Z-fork.N) come from antoncuranz/orca, not stablyai/orca; see FORK.md.
const FORK_VERSION_PATTERN = /^\d+\.\d+\.\d+-fork\.\d+$/

/**
 * True when the running build is one of this fork's releases. Those builds are updated by
 * fork/install-windows.ps1, so the in-app updater must never offer upstream releases for them.
 */
export function isForkReleaseBuild(version: string): boolean {
  return FORK_VERSION_PATTERN.test(version)
}
