// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.resolve(process.cwd(), 'src/app/AppShell.module.css'), 'utf8');

/*
 * jsdom does no layout, so guard the selectors. A wrong value here once left the desktop
 * "0 1fr" grid active on phones: the content column was 0px wide and the screen was blank.
 */
describe('app shell layout CSS', () => {
  it('only targets sidebar states the shell actually renders', () => {
    const values = [...css.matchAll(/data-sidebar='([^']*)'/g)].map((m) => m[1]);
    expect(values.filter((v) => v !== 'open' && v !== 'closed')).toEqual([]);
  });

  it('gives a closed sidebar a single full-width column on narrow screens', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 768px)'));
    expect(narrow).toMatch(
      /\.shell\[data-sidebar='closed'\]\s*\{\s*grid-template-columns: minmax\(0, 1fr\);/,
    );
  });
});
