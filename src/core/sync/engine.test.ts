// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createFakeGitHub } from '@/test/fakeGitHub';
import { DaftarDB } from '../db/dexie';
import type { Page } from '../model/types';
import { createBackupRepo } from '../repo/backupRepo';
import { createBundleRepo } from '../repo/bundleRepo';
import { createSnapshotRepo } from '../repo/snapshotRepo';
import { createSnapshotService } from '../versions/service';
import { createSyncConfigRepo } from './configRepo';
import { runSync } from './engine';
import { createGitHubRepo } from './github';
import { createLocalStore, type LocalStoreHooks } from './localStore';
import type { SyncOptions } from './types';

type Fake = ReturnType<typeof createFakeGitHub>;
let n = 0;
const open: DaftarDB[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.delete()));
});

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const page = (id: string, text = id, extra: Partial<Page> = {}): Page => ({
  id,
  parentId: null,
  kind: 'page',
  title: id,
  icon: null,
  cover: null,
  order: 'a0',
  content: doc(text),
  props: {},
  isFavorite: false,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

async function device(
  gh: Fake,
  { hooks, discard = [] as string[] }: { hooks?: LocalStoreHooks; discard?: string[] } = {},
) {
  const name = `sync-test-${++n}`;
  const db = new DaftarDB(name);
  open.push(db);
  const config = createSyncConfigRepo(`${name}-config`);
  await config.setConfig({ repo: 'me/notes', token: gh.token, enabled: true, lastSyncAt: null });
  const local = createLocalStore(db, hooks);
  const options: SyncOptions = {
    repo: 'me/notes',
    copyTitle: (t) => `${t} (conflict)`,
    discardable: () => discard,
  };
  const sync = () =>
    runSync({
      remote: createGitHubRepo({ repo: 'me/notes', token: gh.token, fetch: gh.fetch }),
      local,
      state: config,
      options,
    });
  const titles = async () => (await db.pages.toArray()).map((p) => p.title).sort();
  return { db, config, sync, titles };
}

async function pair() {
  const gh = createFakeGitHub();
  const a = await device(gh);
  const b = await device(gh);
  await a.db.pages.bulkPut([page('p1'), page('p2')]);
  await a.sync();
  await b.sync();
  return { gh, a, b };
}

describe('sync engine', () => {
  it('initialises an empty repository and copies everything, binary attachments included', async () => {
    const gh = createFakeGitHub();
    const a = await device(gh);
    const bytes = new Uint8Array([0, 255, 1, 128, 10, 0]);
    await a.db.pages.put(page('p1'));
    await a.db.assets.put({
      id: 'f1', pageId: 'p1', name: 'x.bin', type: 'application/octet-stream', size: 6,
      blob: new Blob([bytes]), createdAt: 1,
    });
    await createSnapshotService(createSnapshotRepo(a.db)).capture(page('p1'), 'manual', 'v1', 5);
    await a.sync();
    expect(gh.paths()).toEqual(
      expect.arrayContaining(['assets/f1.bin', 'assets/f1.json', 'manifest.json', 'pages/p1.json']),
    );
    expect(gh.paths().some((p) => p.startsWith('history/p1/'))).toBe(true);
    expect([...gh.bytes('assets/f1.bin')]).toEqual([...bytes]);
    expect(gh.commitCount()).toBe(2); // initial + exactly one atomic commit

    const b = await device(gh);
    await b.sync();
    const asset = await b.db.assets.get('f1');
    expect([...new Uint8Array(await asset!.blob.arrayBuffer())]).toEqual([...bytes]);
    expect(await b.db.snapshots.count()).toBe(1);

    const commits = gh.commitCount();
    gh.requests.length = 0;
    await a.sync();
    await b.sync();
    expect(gh.commitCount()).toBe(commits);
  });

  it('costs two reads when nothing changed', async () => {
    const { gh, a } = await pair();
    gh.requests.length = 0;
    await a.sync();
    expect(gh.requests).toEqual(['GET ', 'GET /git/ref/heads/main']);
  });

  it('propagates edits and deletions both ways', async () => {
    const { gh, a, b } = await pair();
    await a.db.pages.put(page('p1', 'edited on a', { updatedAt: 5 }));
    await b.db.pages.delete('p2');
    await a.sync();
    await b.sync();
    await a.sync();
    expect((await b.db.pages.get('p1'))?.content).toEqual(doc('edited on a'));
    expect(await a.db.pages.get('p2')).toBeUndefined();
    expect(gh.paths()).not.toContain('pages/p2.json');
  });

  it('keeps the newer version and saves the other as a conflict copy', async () => {
    const { a, b } = await pair();
    await a.db.pages.put(page('p1', 'from a', { updatedAt: 10 }));
    await b.db.pages.put(page('p1', 'from b', { updatedAt: 20 }));
    await a.sync();
    expect((await b.sync()).conflicts).toBe(1);
    await a.sync();
    for (const d of [a, b]) {
      expect((await d.db.pages.get('p1'))?.content).toEqual(doc('from b'));
      const copy = (await d.db.pages.toArray()).find((p) => p.title === 'p1 (conflict)');
      expect(copy?.content).toEqual(doc('from a'));
      expect(await d.db.pages.count()).toBe(3);
    }
  });

  it('lets an edit win over a delete and keeps what the page depends on', async () => {
    const gh = createFakeGitHub();
    const a = await device(gh);
    const b = await device(gh);
    const child = page('child', 'x', { parentId: 'root' });
    await a.db.pages.bulkPut([page('root'), child]);
    await a.sync();
    await b.sync();
    await a.db.pages.bulkDelete(['root', 'child']);
    await b.db.pages.put({ ...child, content: doc('edited'), updatedAt: 9 });
    await a.sync();
    await b.sync();
    await a.sync();
    expect((await a.db.pages.get('child'))?.content).toEqual(doc('edited'));
    expect(await a.db.pages.get('root')).toBeDefined();
    expect(await b.db.pages.count()).toBe(2);
  });

  it('merges database schema changes made on both devices', async () => {
    const gh = createFakeGitHub();
    const a = await device(gh);
    const b = await device(gh);
    const prop = (id: string) => ({ id, name: id, type: 'text' as const });
    const meta = (ids: string[]) => ({ pageId: 'd', properties: ids.map(prop), views: [] });
    await a.db.pages.put(page('d', '', { kind: 'database' }));
    await a.db.databases.put(meta(['title', 'old']));
    await a.sync();
    await b.sync();
    await a.db.databases.put(meta(['title', 'old', 'fromA']));
    await b.db.databases.put(meta(['title', 'fromB']));
    await a.sync();
    await b.sync();
    await a.sync();
    const ids = (await a.db.databases.get('d'))!.properties.map((p) => p.id).sort();
    expect(ids).toEqual(['fromA', 'fromB', 'title']);
  });

  it('drops untouched first-run pages on a fresh device', async () => {
    const gh = createFakeGitHub();
    const a = await device(gh);
    await a.db.pages.put(page('real'));
    await a.sync();
    const b = await device(gh, { discard: ['seed'] });
    await b.db.pages.put(page('seed'));
    await b.sync();
    expect(await b.titles()).toEqual(['real']);
    expect(gh.paths()).not.toContain('pages/seed.json');
  });

  it('never deletes remotely after a restore or a wiped database', async () => {
    const { gh, a } = await pair();
    const backups = createBackupRepo(a.db);
    await a.db.pages.delete('p2');
    await backups.create('manual', 1);
    await a.db.pages.put(page('p2'));
    const record = (await backups.get('manual'))!;
    await createBundleRepo(a.db).replaceAll({ pages: record.pages, databases: [], assets: [] });
    await a.sync();
    expect(gh.paths()).toContain('pages/p2.json');
    expect(await a.titles()).toEqual(['p1', 'p2']);

    await a.db.delete();
    await a.db.open();
    await a.sync();
    expect(gh.paths()).toEqual(['manifest.json', 'pages/p1.json', 'pages/p2.json']);
    expect(await a.titles()).toEqual(['p1', 'p2']);
  });

  it('retries when another device pushed first', async () => {
    const { gh, a, b } = await pair();
    await a.db.pages.put(page('pa'));
    await b.db.pages.put(page('pb'));
    let raced = false;
    gh.intercept = async (method) => {
      if (method === 'PATCH' && !raced) {
        raced = true;
        await b.sync();
      }
    };
    await a.sync();
    expect(await a.titles()).toEqual(['p1', 'p2', 'pa', 'pb']);
    expect(gh.paths()).toContain('pages/pa.json');
  });

  it('recovers after the connection drops in the middle', async () => {
    const { gh, a, b } = await pair();
    await a.db.pages.put(page('p1', 'from a', { updatedAt: 10 }));
    await a.sync();
    await b.db.pages.put(page('p1', 'from b', { updatedAt: 5 }));
    for (const failAt of ['POST /git/commits', 'PATCH /git/refs/heads/main', 'GET /git/blobs/']) {
      gh.intercept = (method, path) => {
        if (`${method} ${path}`.startsWith(failAt)) throw new TypeError('network down');
      };
      await expect(b.sync()).rejects.toMatchObject({ code: 'offline' });
      expect((await b.db.pages.get('p1'))?.content).toEqual(doc('from b'));
    }
    gh.intercept = null;
    await b.sync();
    expect((await b.db.pages.get('p1'))?.content).toEqual(doc('from a'));
    expect(await b.db.pages.count()).toBe(3);
  });

  it('does not overwrite a page that is being edited, then keeps both versions', async () => {
    const gh = createFakeGitHub();
    const a = await device(gh);
    let typing = false;
    const b = await device(gh, { hooks: { isBusy: (id) => typing && id === 'p1' } });
    await a.db.pages.put(page('p1'));
    await a.sync();
    await b.sync();
    await a.db.pages.put(page('p1', 'remote edit', { updatedAt: 5 }));
    await a.sync();
    typing = true;
    expect((await b.sync()).skipped).toBe(1);
    expect((await b.db.pages.get('p1'))?.content).toEqual(doc('p1'));
    typing = false;
    await b.db.pages.put(page('p1', 'typed', { updatedAt: 9 }));
    await b.sync();
    const texts = (await b.db.pages.toArray()).map((p) => JSON.stringify(p.content)).join();
    expect(texts).toContain('typed');
    expect(texts).toContain('remote edit');
  });

  it('adopts a repository that already has a README, and still propagates deletions', async () => {
    const gh = createFakeGitHub();
    await gh.fetch('https://api.github.com/repos/me/notes/contents/README.md', {
      method: 'PUT',
      headers: { authorization: `Bearer ${gh.token}` },
      body: JSON.stringify({ content: btoa('hi'), message: 'init' }),
    });
    const a = await device(gh);
    await a.db.pages.bulkPut([page('p1'), page('p2')]);
    await a.sync();
    expect(gh.paths()).toContain('manifest.json');
    await a.db.pages.delete('p2');
    await a.sync();
    expect(gh.paths()).toEqual(['README.md', 'manifest.json', 'pages/p1.json']);
  });

  it('refuses public repositories and reports auth and rate limits', async () => {
    const gh = createFakeGitHub({ private: false });
    const a = await device(gh);
    await a.db.pages.put(page('secret'));
    await expect(a.sync()).rejects.toMatchObject({ code: 'public' });
    expect(gh.paths()).toEqual([]);
    gh.private = true;
    gh.intercept = () =>
      new Response('{"message":"API rate limit exceeded"}', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '2000000000' },
      });
    await expect(a.sync()).rejects.toMatchObject({ code: 'rateLimit', retryAt: 2_000_000_000_000 });
    gh.intercept = () => new Response('{"message":"Bad credentials"}', { status: 401 });
    await expect(a.sync()).rejects.toMatchObject({ code: 'auth' });
  });

  it('never lets the token into the notes repository, exports or backups', async () => {
    const { gh, a } = await pair();
    await createBackupRepo(a.db).create('manual', 1);
    const everything = [
      gh.bodies.join(),
      ...gh.paths().map((p) => gh.text(p)),
      JSON.stringify(await createBundleRepo(a.db).readAll()),
      ...(await Promise.all(a.db.tables.map(async (t) => JSON.stringify(await t.toArray())))),
    ].join();
    expect(everything).not.toContain(gh.token);
    await a.config.clear();
    expect(await a.config.getConfig()).toBeNull();
  });
});
