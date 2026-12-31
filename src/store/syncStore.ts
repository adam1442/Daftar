import { create } from 'zustand';
import type { SyncErrorCode } from '@/core/sync/errors';

export type SyncStatus = 'off' | 'paused' | 'idle' | 'syncing' | 'offline' | 'error';

/** What the UI shows about synchronisation. The token is deliberately not part of it. */
export interface SyncViewState {
  status: SyncStatus;
  /** `owner/name` once connected. */
  repo: string | null;
  enabled: boolean;
  lastSyncAt: number | null;
  error: SyncErrorCode | null;
  /** Conflict copies made by the last run. */
  conflicts: number;
}

export const useSyncStore = create<SyncViewState>()(() => ({
  status: 'off',
  repo: null,
  enabled: false,
  lastSyncAt: null,
  error: null,
  conflicts: 0,
}));
