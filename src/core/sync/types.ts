import type { ID, Page } from '../model/types';

/** One local file as the repository would store it. */
export interface LocalEntry {
  sha: string;
  /** JSON files only; used for the compare-and-swap when applying. */
  text?: string;
  /** The record exists but cannot be encoded: leave the remote copy alone. */
  unreadable?: boolean;
  read(): Promise<Uint8Array>;
}

export interface LocalChange {
  path: string;
  /** `null` = delete. */
  bytes: Uint8Array | null;
  /** What the path held when it was read; a record that changed since is left alone. */
  expected: LocalEntry | undefined;
}

export interface LocalStore {
  /** Identity of the local database: a new value means "my history with the remote is void". */
  epoch(): Promise<string>;
  read(): Promise<Map<string, LocalEntry>>;
  /** Returns the paths that were NOT applied because the record changed or is being edited. */
  apply(changes: readonly LocalChange[]): Promise<Set<string>>;
  /** Safety copy before the first merge of two non-empty sides. */
  backup(): Promise<void>;
}

export interface SyncState {
  repo: string;
  epoch: string;
  head: string | null;
  /** path -> blob SHA at the last successful sync. */
  base: Record<string, string>;
  /** False when something was skipped, so the next run must look at the tree again. */
  clean: boolean;
}

export interface SyncStateStore {
  load(): Promise<SyncState | null>;
  save(state: SyncState): Promise<void>;
}

export interface SyncOptions {
  /** `owner/name` */
  repo: string;
  copyTitle(title: string): string;
  /** Ids of untouched first-run pages to drop instead of uploading beside existing notes. */
  discardable(pages: readonly Page[]): readonly ID[];
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  conflicts: number;
  skipped: number;
}
