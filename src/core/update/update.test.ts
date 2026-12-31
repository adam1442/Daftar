import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { CHECK_INTERVAL_MS, checkForUpdate, shouldAutoCheck } from './check';
import { parseNotes } from './notes';
import { assetUrl, hasPackage, packageName, parseRelease } from './release';
import { compareVersions, isNewer, parseVersion } from './semver';

const payload = (tag: string, extra: object = {}) => ({
  tag_name: tag,
  body: 'notes',
  html_url: 'https://evil.example/',
  assets: [{ name: 'Daftar-1.2.0-win-x64-portable.zip' }, { name: 'SHA256SUMS.txt' }],
  ...extra,
});

describe('semver', () => {
  it('compares numerically, not as text', () => {
    expect(compareVersions([1, 10, 0], [1, 9, 9])).toBe(1);
    expect(compareVersions([1, 0, 0], [1, 0, 0])).toBe(0);
    expect(isNewer('v1.0.10', '1.0.9')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('0.9.0', '1.0.0')).toBe(false);
  });

  it('rejects anything that is not X.Y.Z', () => {
    for (const bad of ['1.0', '1.0.0-beta', '01.0.0', 'x', '1.0.0/..']) {
      expect(parseVersion(bad)).toBeNull();
    }
    expect(isNewer('2.0.0', 'unknown')).toBe(false);
  });
});

describe('release', () => {
  it('names the package of each platform', () => {
    expect(packageName('windows', '1.2.0')).toBe('Daftar-1.2.0-win-x64-portable.zip');
    expect(packageName('android', '1.2.0')).toBe('Daftar-1.2.0-android-universal.apk');
  });

  it('requires both the package and the checksums, and ignores URLs from the response', () => {
    const release = parseRelease(payload('v1.2.0'));
    expect(release).not.toBeNull();
    expect(hasPackage(release!, 'windows')).toBe(true);
    expect(hasPackage(release!, 'android')).toBe(false);
    expect(hasPackage({ ...release!, files: release!.files.slice(0, 1) }, 'windows')).toBe(false);
    expect(release!.pageUrl).toBe('https://github.com/adam1442/Daftar/releases/tag/v1.2.0');
    expect(assetUrl('1.2.0', 'a.apk')).toBe(
      'https://github.com/adam1442/Daftar/releases/download/v1.2.0/a.apk',
    );
  });

  it('ignores drafts, pre-releases and odd tags', () => {
    expect(parseRelease(payload('v1.2.0', { draft: true }))).toBeNull();
    expect(parseRelease(payload('v1.2.0', { prerelease: true }))).toBeNull();
    expect(parseRelease(payload('build-7'))).toBeNull();
    expect(parseRelease(null)).toBeNull();
  });
});

describe('checkForUpdate', () => {
  const reply = (status: number, body: unknown = {}) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('reports a newer release without sending credentials', async () => {
    const fetcher = reply(200, payload('v1.2.0'));
    expect((await checkForUpdate('1.0.0', fetcher)).kind).toBe('available');
    const init = vi.mocked(fetcher).mock.calls[0]?.[1];
    expect(init?.credentials).toBe('omit');
    expect(JSON.stringify(init?.headers)).not.toMatch(/authorization/i);
  });

  it('maps the other outcomes', async () => {
    expect(await checkForUpdate('1.2.0', reply(200, payload('v1.2.0')))).toEqual({
      kind: 'current',
    });
    expect(await checkForUpdate('1.0.0', reply(404))).toEqual({ kind: 'current' });
    expect(await checkForUpdate('1.0.0', reply(403))).toEqual({
      kind: 'error',
      error: 'rateLimit',
    });
    expect(await checkForUpdate('1.0.0', reply(500))).toEqual({ kind: 'error', error: 'server' });
    const down = vi.fn(async () => {
      throw new TypeError('failed to fetch');
    }) as unknown as typeof fetch;
    expect(await checkForUpdate('1.0.0', down)).toEqual({ kind: 'error', error: 'offline' });
  });

  it('checks automatically at most once a day', () => {
    expect(shouldAutoCheck(null, 1000)).toBe(true);
    expect(shouldAutoCheck(1000, 1000 + CHECK_INTERVAL_MS - 1)).toBe(false);
    expect(shouldAutoCheck(1000, 1000 + CHECK_INTERVAL_MS)).toBe(true);
    expect(shouldAutoCheck(5000, 1000)).toBe(true);
  });
});

describe('release notes', () => {
  it('turns Markdown into plain text blocks without markup or links', () => {
    expect(
      parseNotes(
        '## New\n- **Bold** [link](javascript:alert(1))\n<img src=x onerror=alert(1)>\n<!-- hidden -->\ntext',
      ),
    ).toEqual([
      { kind: 'heading', text: 'New' },
      { kind: 'item', text: expect.stringMatching(/^Bold link\)?$/) },
      { kind: 'text', text: 'text' },
    ]);
  });
});

describe('version files', () => {
  it('carry the same version', () => {
    const read = (path: string) => readFileSync(path, 'utf8').replace(/\r/g, '');
    const version = (JSON.parse(read('package.json')) as { version: string }).version;
    expect((JSON.parse(read('src-tauri/tauri.conf.json')) as { version: string }).version).toBe(
      version,
    );
    expect(read('src-tauri/Cargo.toml')).toContain(`name = "daftar"\nversion = "${version}"`);
    expect(read('src-tauri/Cargo.lock')).toContain(`name = "daftar"\nversion = "${version}"`);
  });
});
