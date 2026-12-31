import { describe, expect, it } from 'vitest';
import { parseRepoInput } from './github';
import { gitBlobSha, parsePath, stableJson, utf8 } from './serialize';

describe('sync serialisation', () => {
  it('matches git blob hashing and sorts keys', async () => {
    expect(await gitBlobSha(utf8('hello\n'))).toBe('ce013625030ba8dba906f756967f9e9ca394464a');
    expect(stableJson({ b: 1, a: { d: undefined, c: 2 } })).toBe(stableJson({ a: { c: 2 }, b: 1 }));
  });

  it('only manages its own paths', () => {
    expect(parsePath('history/p1/s1.json')).toEqual({ kind: 'history', pageId: 'p1', id: 's1' });
    expect(parsePath('README.md')).toBeNull();
    expect(parsePath('pages/../x.json')).toBeNull();
  });

  it('parses repository input', () => {
    expect(parseRepoInput('https://github.com/me/notes.git')).toBe('me/notes');
    expect(parseRepoInput('git@github.com:me/notes')).toBe('me/notes');
    expect(parseRepoInput(' me/notes/ ')).toBe('me/notes');
    expect(parseRepoInput('notes')).toBeNull();
  });
});
