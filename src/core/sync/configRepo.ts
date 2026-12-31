import Dexie, { type Table } from 'dexie';
import type { SyncState, SyncStateStore } from './types';

/**
 * Sync settings live in their OWN IndexedDB database. The token therefore cannot reach any export,
 * backup or raw dump of the workspace database, nor the notes repository.
 */
export const SYNC_DB_NAME = 'daftar-sync-local';

export interface SyncConfig {
  /** `owner/name` */
  repo: string;
  token: string;
  enabled: boolean;
  lastSyncAt: number | null;
}

export interface SyncConfigRepo extends SyncStateStore {
  getConfig(): Promise<SyncConfig | null>;
  setConfig(config: SyncConfig): Promise<void>;
  /** Forgets the token and the sync history. */
  clear(): Promise<void>;
}

export function createSyncConfigRepo(name: string = SYNC_DB_NAME): SyncConfigRepo {
  const db = new Dexie(name);
  db.version(1).stores({ kv: 'key' });
  const kv = (): Table<{ key: string; value: unknown }, string> => db.table('kv');
  const get = async (key: string): Promise<unknown> => (await kv().get(key))?.value;
  return {
    getConfig: async () => ((await get('config')) as SyncConfig | undefined) ?? null,
    setConfig: async (value) => {
      await kv().put({ key: 'config', value });
    },
    load: async () => ((await get('state')) as SyncState | undefined) ?? null,
    save: async (value) => {
      // A run that outlives "disconnect" must not bring state back.
      await db.transaction('rw', kv(), async () => {
        if (await kv().get('config')) await kv().put({ key: 'state', value });
      });
    },
    clear: () => kv().clear(),
  };
}
