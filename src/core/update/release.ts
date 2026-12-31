import { parseVersion } from './semver';

export const UPDATE_REPO = 'adam1442/Daftar';
export const LATEST_RELEASE_URL = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
export const CHECKSUMS_NAME = 'SHA256SUMS.txt';
const MAX_NOTES = 20_000;

export type UpdateTarget = 'windows' | 'android';

export interface Release {
  version: string;
  notes: string;
  pageUrl: string;
  /** Names of the files attached to the release. */
  files: string[];
}

export function packageName(target: UpdateTarget, version: string): string {
  return target === 'windows'
    ? `Daftar-${version}-win-x64-portable.zip`
    : `Daftar-${version}-android-universal.apk`;
}

/**
 * Download and page links are built from the repository and version, never taken from the API
 * response, so a tampered response cannot point the app anywhere outside GitHub.
 */
export function assetUrl(version: string, name: string): string {
  return `https://github.com/${UPDATE_REPO}/releases/download/v${version}/${encodeURIComponent(name)}`;
}

export function releasePageUrl(version: string): string {
  return `https://github.com/${UPDATE_REPO}/releases/tag/v${version}`;
}

/** Null for drafts, pre-releases, unexpected tags and malformed responses. */
export function parseRelease(json: unknown): Release | null {
  if (typeof json !== 'object' || json === null) return null;
  const data = json as Record<string, unknown>;
  const tag = data['tag_name'];
  if (typeof tag !== 'string' || !tag.startsWith('v') || !parseVersion(tag)) return null;
  if (data['draft'] === true || data['prerelease'] === true) return null;
  const version = tag.slice(1);
  const assets = Array.isArray(data['assets']) ? (data['assets'] as unknown[]) : [];
  const files = assets.flatMap((asset) => {
    const name = (asset as { name?: unknown } | null)?.name;
    return typeof name === 'string' ? [name] : [];
  });
  const body = data['body'];
  return {
    version,
    notes: typeof body === 'string' ? body.slice(0, MAX_NOTES) : '',
    pageUrl: releasePageUrl(version),
    files,
  };
}

/** The platform's package can only be installed when both it and the checksum list are attached. */
export function hasPackage(release: Release, target: UpdateTarget): boolean {
  return (
    release.files.includes(packageName(target, release.version)) &&
    release.files.includes(CHECKSUMS_NAME)
  );
}
