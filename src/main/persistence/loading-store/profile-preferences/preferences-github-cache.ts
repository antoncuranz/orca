import type { PersistedState } from '../../../../shared/orca-profiles/persisted-state-types'
import type { StoreRuntimeState } from '../store-runtime-state'
import { persistGithubCache } from '../github-cache/github-cache-persistence'

type CacheRuntime = Parameters<typeof persistGithubCache>[0] &
  Pick<StoreRuntimeState, 'state' | 'githubCacheDirty' | 'githubCacheWriteListeners'>

export function setPreferencesGitHubCache(
  runtime: CacheRuntime,
  cache: PersistedState['githubCache']
): void {
  runtime.state.githubCache = cache
  runtime.githubCacheDirty = true
  persistGithubCache(runtime)
  for (const listener of runtime.githubCacheWriteListeners) {
    listener()
  }
}

export function onPreferencesGitHubCacheWritten(
  runtime: CacheRuntime,
  listener: () => void
): () => void {
  runtime.githubCacheWriteListeners.add(listener)
  return () => runtime.githubCacheWriteListeners.delete(listener)
}
