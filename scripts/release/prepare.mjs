// Validates a release version and writes it into the four version files (plus package-lock.json) and
// CHANGELOG.md. Inputs come only from the environment (never interpolated into a shell):
//   VERSION      X.Y.Z
//   CHANGELOG    changes separated by "|"
//   TAGS         optional, newline separated; defaults to `git tag -l "v*"`
//   NOTES_PATH   optional, defaults to release-notes.md
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const fail = (message) => {
  console.error(`::error::${message}`);
  process.exit(1);
};

/** Android's versionCode is major*1000000 + minor*1000 + patch, so minor and patch stop at 999. */
const PATTERN = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/;
const parse = (text) => PATTERN.exec(text)?.slice(1).map(Number) ?? null;
const code = ([major, minor, patch]) => major * 1_000_000 + minor * 1000 + patch;

const version = (process.env.VERSION ?? '').trim();
const parsed = parse(version);
if (!parsed || code(parsed) === 0) fail('نسخه باید به شکل X.Y.Z و بزرگ‌تر از 0.0.0 باشد.');

const items = (process.env.CHANGELOG ?? '')
  .split('|')
  .map((item) => item.replace(/\s+/g, ' ').trim().replace(/^[-*•]\s*/, ''))
  .filter(Boolean);
if (items.length === 0) fail('فهرست تغییرات خالی است.');

const tags = (process.env.TAGS ?? execFileSync('git', ['tag', '-l', 'v*'], { encoding: 'utf8' }))
  .split('\n')
  .map((tag) => parse(tag.trim().replace(/^v/, '')))
  .filter(Boolean);
const highest = Math.max(0, ...tags.map(code));
if (code(parsed) <= highest) fail(`نسخهٔ ${version} تکراری یا کوچک‌تر از آخرین تگ منتشرشده است.`);

const current = parse(JSON.parse(readFileSync('package.json', 'utf8')).version);
if (current && code(parsed) < code(current)) {
  fail(`نسخهٔ ${version} کوچک‌تر از نسخهٔ فعلی پروژه (${current.join('.')}) است.`);
}

/** Replaces exactly the matched version and fails loudly if a file no longer looks as expected. */
function bump(path, pattern, count = 1) {
  const before = readFileSync(path, 'utf8');
  let seen = 0;
  const after = before.replace(pattern, (match, head, tail) => {
    seen += 1;
    return `${head}${version}${tail}`;
  });
  if (seen < count) fail(`الگوی نسخه در ${path} پیدا نشد.`);
  writeFileSync(path, after);
}

// The first "version" key of these JSON files is the project's own.
bump('package.json', /("version":\s*")[^"]*(")/);
bump('src-tauri/tauri.conf.json', /("version":\s*")[^"]*(")/);
bump('src-tauri/Cargo.toml', /(\[package\]\r?\nname = "daftar"\r?\nversion = ")[^"]*(")/);
bump('src-tauri/Cargo.lock', /(name = "daftar"\r?\nversion = ")[^"]*(")/);

const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
lock.version = version;
lock.packages[''].version = version;
writeFileSync('package-lock.json', `${JSON.stringify(lock, null, 2)}\n`);

const list = items.map((item) => `- ${item}`).join('\n');
const section = `## ${version} - ${new Date().toISOString().slice(0, 10)}\n\n${list}\n\n`;
const title = '# Changelog\n\n';
let log = readFileSync('CHANGELOG.md', 'utf8').replace(/\r\n/g, '\n');
if (log.startsWith(title)) log = log.slice(title.length);
// A repeated run for the same version replaces its section instead of adding a second one.
log = log
  .split(/(?=^## )/m)
  .filter((part) => !part.startsWith(`## ${version} - `))
  .join('');
writeFileSync('CHANGELOG.md', title + section + log);

writeFileSync(process.env.NOTES_PATH ?? 'release-notes.md', `${list}\n`);
console.log(`Prepared ${version} (Android versionCode ${code(parsed)})`);
