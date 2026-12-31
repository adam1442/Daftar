import { LATEST_RELEASE_URL, parseRelease, type Release } from './release';
import { isNewer } from './semver';

export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type CheckError = 'offline' | 'rateLimit' | 'server';

export type CheckResult =
  | { kind: 'available'; release: Release }
  | { kind: 'current' }
  | { kind: 'error'; error: CheckError };

/** At most one automatic check per day. A clock moved backwards must not block checks forever. */
export function shouldAutoCheck(lastCheckAt: number | null, now: number): boolean {
  return lastCheckAt === null || now < lastCheckAt || now - lastCheckAt >= CHECK_INTERVAL_MS;
}

/** Anonymous request: no token is ever sent. */
export async function checkForUpdate(
  currentVersion: string,
  fetcher: typeof fetch = fetch,
  timeoutMs = 15_000,
): Promise<CheckResult> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetcher(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      credentials: 'omit',
      signal: abort.signal,
    });
    // 404: nothing has been published yet.
    if (response.status === 404) return { kind: 'current' };
    if (response.status === 403 || response.status === 429) {
      return { kind: 'error', error: 'rateLimit' };
    }
    if (!response.ok) return { kind: 'error', error: 'server' };
    const release = parseRelease(await response.json());
    if (!release) return { kind: 'error', error: 'server' };
    return isNewer(release.version, currentVersion)
      ? { kind: 'available', release }
      : { kind: 'current' };
  } catch (error) {
    return { kind: 'error', error: error instanceof SyntaxError ? 'server' : 'offline' };
  } finally {
    clearTimeout(timer);
  }
}
