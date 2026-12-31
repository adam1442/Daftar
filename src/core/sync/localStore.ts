import type { DaftarDB } from '../db/dexie';
import { extractMentionTargets } from '../editor/docQuery';
import type { DatabaseMeta } from '../model/database';
import { newId } from '../model/ids';
import type { Asset, ID, Page } from '../model/types';
import { createBackupRepo } from '../repo/backupRepo';
import { createRelationRepo } from '../repo/relationRepo';
import { SETTING_KEYS, createSettingsRepo } from '../repo/settingsRepo';
import { createSnapshotRepo } from '../repo/snapshotRepo';
import { createSnapshotService, recordsToFiles } from '../versions/service';
import type { SnapshotFile } from '../versions/types';
import {
  assetBinPath,
  assetMetaPath,
  databasePath,
  fromUtf8,
  gitBlobSha,
  historyPath,
  pagePath,
  parsePath,
  serializeAssetMeta,
  serializeDatabase,
  serializePage,
  serializeSnapshot,
  utf8,
} from './serialize';
import type { LocalChange, LocalEntry, LocalStore } from './types';

/** What `apply` really wrote, so the running app can refresh itself. */
export interface Applied {
  pages: Page[];
  removedPages: ID[];
  databases: DatabaseMeta[];
  removedDatabases: ID[];
}

export interface LocalStoreHooks {
  /** True while the page has an unsaved edit in memory; it must not be overwritten now. */
  isBusy?(pageId: ID): boolean;
  onApplied?(applied: Applied): void | Promise<void>;
}

export const PRE_SYNC_SLOT = 'pre-sync';

async function textEntry(text: string): Promise<LocalEntry> {
  const bytes = utf8(text);
  return { text, sha: await gitBlobSha(bytes), read: async () => bytes };
}

export function createLocalStore(db: DaftarDB, hooks: LocalStoreHooks = {}): LocalStore {
  const settings = createSettingsRepo(db);
  const snapshots = createSnapshotService(createSnapshotRepo(db));
  // Attachments and history entries never change once written, so their hashes are computed once.
  const hashed = new Map<string, LocalEntry>();

  return {
    epoch: async () => {
      const current = await settings.get(SETTING_KEYS.syncEpoch);
      if (typeof current === 'string') return current;
      const next = newId();
      await settings.set(SETTING_KEYS.syncEpoch, next);
      return next;
    },

    backup: async () => {
      await createBackupRepo(db).create(PRE_SYNC_SLOT, Date.now());
    },

    read: async () => {
      const [pages, metas, assets, records] = await db.transaction(
        'r',
        db.pages,
        db.databases,
        db.assets,
        db.snapshots,
        () =>
          Promise.all([
            db.pages.toArray(),
            db.databases.toArray(),
            db.assets.toArray(),
            db.snapshots.toArray(),
          ]),
      );
      const out = new Map<string, LocalEntry>();
      for (const page of pages) out.set(pagePath(page.id), await textEntry(serializePage(page)));
      for (const meta of metas) out.set(databasePath(meta.pageId), await textEntry(serializeDatabase(meta)));
      for (const asset of assets) {
        out.set(assetMetaPath(asset.id), await textEntry(serializeAssetMeta(asset)));
        const key = `bin:${asset.id}:${asset.size}:${asset.createdAt}`;
        let entry = hashed.get(key);
        if (!entry) {
          const read = async (): Promise<Uint8Array> => {
            const stored = await db.assets.get(asset.id);
            if (!stored) throw new Error('attachment vanished during sync');
            return new Uint8Array(await stored.blob.arrayBuffer());
          };
          entry = { sha: await gitBlobSha(await read()), read };
          hashed.set(key, entry);
        }
        out.set(assetBinPath(asset.id), entry);
      }
      for (const record of records) {
        const key = `history:${record.id}:${record.hash}:${record.createdAt}`;
        let entry = hashed.get(key);
        if (!entry) {
          const [file] = await recordsToFiles([record]);
          if (!file) {
            const read = async () => new Uint8Array();
            out.set(historyPath(record.pageId, record.id), { sha: 'unreadable', unreadable: true, read });
            continue;
          }
          entry = await textEntry(serializeSnapshot(file));
          hashed.set(key, entry);
        }
        out.set(historyPath(record.pageId, record.id), entry);
      }
      return out;
    },

    apply: async (changes) => {
      const skipped = new Set<string>();
      const applied: Applied = { pages: [], removedPages: [], databases: [], removedDatabases: [] };
      const json = (c: LocalChange): unknown => JSON.parse(fromUtf8(c.bytes!));

      // Everything asynchronous that is not IndexedDB happens before the transaction.
      const assetChanges = new Map<ID, { bin?: LocalChange; meta?: LocalChange }>();
      const history: SnapshotFile[] = [];
      const removedHistory: ID[] = [];
      for (const change of changes) {
        const info = parsePath(change.path);
        if (info?.kind === 'assetBin' || info?.kind === 'assetMeta') {
          const slot = assetChanges.get(info.id) ?? {};
          slot[info.kind === 'assetBin' ? 'bin' : 'meta'] = change;
          assetChanges.set(info.id, slot);
        } else if (info?.kind === 'history') {
          if (change.bytes === null) removedHistory.push(info.id);
          else history.push(json(change) as SnapshotFile);
        }
      }
      const records = await snapshots.prepare(history);

      await db.transaction(
        'rw',
        [db.pages, db.databases, db.assets, db.snapshots, db.links],
        async () => {
          for (const change of changes) {
            const info = parsePath(change.path);
            if (info?.kind === 'page') {
              const current = await db.pages.get(info.id);
              const text = current ? serializePage(current) : undefined;
              if (text !== change.expected?.text || hooks.isBusy?.(info.id)) {
                skipped.add(change.path);
              } else if (change.bytes === null) {
                await db.pages.delete(info.id);
                await db.links.where('sourceId').equals(info.id).delete();
                applied.removedPages.push(info.id);
              } else {
                const page = json(change) as Page;
                await db.pages.put(page);
                applied.pages.push(page);
              }
            } else if (info?.kind === 'database') {
              const current = await db.databases.get(info.id);
              const text = current ? serializeDatabase(current) : undefined;
              if (text !== change.expected?.text) skipped.add(change.path);
              else if (change.bytes === null) {
                await db.databases.delete(info.id);
                applied.removedDatabases.push(info.id);
              } else {
                const meta = json(change) as DatabaseMeta;
                await db.databases.put(meta);
                applied.databases.push(meta);
              }
            }
          }

          for (const [id, { bin, meta }] of assetChanges) {
            if (bin?.bytes === null || meta?.bytes === null) {
              await db.assets.delete(id);
              continue;
            }
            const current = await db.assets.get(id);
            const info = meta ? (json(meta) as Omit<Asset, 'blob'>) : current;
            const blob = bin
              ? new Blob([bin.bytes as Uint8Array<ArrayBuffer>], { type: info?.type ?? '' })
              : current?.blob;
            if (!info || !blob || info.id !== id) {
              // Half an attachment (hand-edited repository): wait for the other half.
              for (const c of [bin, meta]) if (c) skipped.add(c.path);
              continue;
            }
            const { pageId, name, type, size, createdAt } = info;
            await db.assets.put({ id, pageId, name, type, size, createdAt, blob });
          }

          if (removedHistory.length > 0) await db.snapshots.bulkDelete(removedHistory);
          if (records.length > 0) await db.snapshots.bulkPut(records);

          for (const page of applied.pages) {
            await db.links.where('sourceId').equals(page.id).delete();
            const targets = [...new Set(extractMentionTargets(page.content))].filter((t) => t !== page.id);
            await db.links.bulkPut(targets.map((targetId) => ({ sourceId: page.id, targetId })));
          }
        },
      );

      // The app is refreshed first: while its memory is stale, a user action could write old data back.
      await hooks.onApplied?.(applied);
      if (applied.pages.length + applied.removedPages.length + applied.databases.length > 0) {
        await createRelationRepo(db).rebuildAll();
      }
      return skipped;
    },
  };
}
