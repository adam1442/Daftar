// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = path.resolve(process.cwd(), 'scripts/release/prepare.mjs');
let dir = '';
const read = (file: string) => readFileSync(path.join(dir, file), 'utf8');
const write = (file: string, text: string) => writeFileSync(path.join(dir, file), text);
const run = (VERSION: string, CHANGELOG = 'یک | دو', TAGS = '') =>
  spawnSync(process.execPath, [script], {
    cwd: dir,
    env: { ...process.env, VERSION, CHANGELOG, TAGS },
    encoding: 'utf8',
  });

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'daftar-release-'));
  mkdirSync(path.join(dir, 'src-tauri'));
  write('package.json', '{ "name": "daftar", "version": "0.0.0" }\n');
  write('package-lock.json', '{ "version": "0.0.0", "packages": { "": { "version": "0.0.0" } } }');
  write('src-tauri/tauri.conf.json', '{ "version": "0.0.0" }\n');
  write('src-tauri/Cargo.toml', '[package]\nname = "daftar"\nversion = "0.0.0"\n');
  write(
    'src-tauri/Cargo.lock',
    'name = "cssparser"\nversion = "0.29.6"\n\nname = "daftar"\nversion = "0.0.0"\n',
  );
  write('CHANGELOG.md', '# Changelog\n\n## Older\n\n- x\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('release preparation', () => {
  it('writes one version everywhere and turns | into bullets', () => {
    expect(run('0.0.1', 'اول | - دوم ||  $(echo x) ').status).toBe(0);
    for (const file of ['package.json', 'package-lock.json', 'src-tauri/tauri.conf.json']) {
      expect(read(file)).toContain('0.0.1');
    }
    expect(read('src-tauri/Cargo.toml')).toContain('version = "0.0.1"');
    expect(read('src-tauri/Cargo.lock')).toContain('name = "daftar"\nversion = "0.0.1"');
    expect(read('src-tauri/Cargo.lock')).toContain('0.29.6');
    expect(read('release-notes.md')).toBe('- اول\n- دوم\n- $(echo x)\n');
    expect(read('CHANGELOG.md')).toMatch(/^# Changelog\n\n## 0\.0\.1 - [\d-]+\n\n- اول/);
    expect(read('CHANGELOG.md')).toContain('## Older');
  });

  it('accepts the current version again without duplicating the changelog section', () => {
    run('0.0.1');
    expect(run('0.0.1').status).toBe(0);
    expect(read('CHANGELOG.md').match(/## 0\.0\.1/g)).toHaveLength(1);
  });

  it('rejects malformed, published, older and empty releases', () => {
    for (const bad of ['1.0', 'v1.0.0', '0.0.0', '1.0.1000', '1.0.0;ls']) {
      expect(run(bad).status, bad).toBe(1);
    }
    expect(run('0.0.2', 'a', 'v0.0.2\n').status).toBe(1);
    expect(run('0.0.2', 'a', 'v0.1.0\n').status).toBe(1);
    expect(run('0.0.2', ' | ').status).toBe(1);
    expect(read('package.json')).toContain('0.0.0');
  });
});
