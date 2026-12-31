import { getDb } from '@/core/db/dexie';
import { createSyncConfigRepo, type SyncConfig } from '@/core/sync/configRepo';
import { runSync } from '@/core/sync/engine';
import { SyncError } from '@/core/sync/errors';
import { createGitHubRepo, parseRepoInput } from '@/core/sync/github';
import { createLocalStore } from '@/core/sync/localStore';
import { createScheduler, type Scheduler } from '@/core/sync/scheduler';
import type { LocalStore } from '@/core/sync/types';
import { useDatabaseStore } from '@/store/databaseStore';
import { useSyncStore, type SyncViewState } from '@/store/syncStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { pristineSeedIds } from './pristineSeed';
import { copyTitle, refreshApp } from './refresh';

/** Wires the pure sync engine to this running app: configuration, triggers and status. */
const configRepo = createSyncConfigRepo();
let config: SyncConfig | null = null;
let scheduler: Scheduler | null = null;
/** Bumped whenever the configuration changes, so a run that started earlier cannot report over it. */
let generation = 0;
let inFlight: Promise<unknown> = Promise.resolve();
const blobCache = new Map<string, Uint8Array>();
// Kept for the whole session: it caches the hashes of attachments and history entries.
let localStore: LocalStore | null = null;
const getLocalStore = (): LocalStore =>
  (localStore ??= createLocalStore(getDb(), {
    isBusy: (id) => useWorkspaceStore.getState().isDirty(id),
    onApplied: refreshApp,
  }));

function publish(): void {
  useSyncStore.setState({
    repo: config?.repo ?? null,
    enabled: config?.enabled ?? false,
    lastSyncAt: config?.lastSyncAt ?? null,
    status: !config ? 'off' : config.enabled ? 'idle' : 'paused',
    error: null,
  });
}

const online = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

/** Only one tab of the app may sync at a time. */
function exclusively<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? (locks.request('daftar-sync', task) as Promise<T>) : task();
}

async function run(): Promise<void> {
  const current = config;
  const mine = generation;
  if (!current?.enabled) return;
  const report = (patch: Partial<SyncViewState>): void => {
    if (mine === generation) useSyncStore.setState(patch);
  };
  if (!online()) {
    report({ status: 'offline', error: 'offline' });
    throw new SyncError('offline');
  }
  report({ status: 'syncing' });
  const task = exclusively(async () => {
    await useWorkspaceStore.getState().settled();
    return runSync({
      remote: createGitHubRepo({ repo: current.repo, token: current.token, blobCache }),
      local: getLocalStore(),
      state: configRepo,
      options: { repo: current.repo, copyTitle, discardable: pristineSeedIds },
    });
  });
  inFlight = task.catch(() => undefined);
  try {
    const result = await task;
    blobCache.clear();
    if (mine !== generation) return;
    config = { ...current, lastSyncAt: Date.now() };
    await configRepo.setConfig(config);
    report({ status: 'idle', error: null, lastSyncAt: config.lastSyncAt, conflicts: useSyncStore.getState().conflicts + result.conflicts });
    if (result.skipped > 0) scheduler?.changed();
  } catch (error) {
    const code = error instanceof SyncError ? error.code : 'server';
    report({ status: code === 'offline' ? 'offline' : 'error', error: code });
    throw error;
  }
}

/** Loads the configuration and arms the automatic triggers. Returns a stop function. */
export function startSync(): () => void {
  const own = createScheduler({ run });
  scheduler = own;
  const changed = (): void => {
    if (config?.enabled) own.changed();
  };
  const stopPages = useWorkspaceStore.subscribe((s, p) => {
    if (s.pages !== p.pages) changed();
  });
  const stopMetas = useDatabaseStore.subscribe((s, p) => {
    if (s.metas !== p.metas) changed();
  });
  const onOnline = (): void => own.poke();
  const onVisibility = (): void => {
    // Going to the background: push right away (the run first flushes pending edits, and the OS may
    // suspend the app later). Coming back: fetch what others pushed.
    own.poke();
  };
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisibility);
  void configRepo
    .getConfig()
    .then((stored) => {
      config = stored;
      publish();
      own.poke();
    })
    .catch(() => undefined);
  return () => {
    own.stop();
    if (scheduler === own) scheduler = null;
    stopPages();
    stopMetas();
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

/** Checks address, token, privacy and write permission. Returns the normalised `owner/name`. */
export async function testConnection(input: string, token: string): Promise<string> {
  const repo = parseRepoInput(input);
  if (!repo) throw new SyncError('badRepo');
  const secret = token.trim() || (config?.repo === repo ? config.token : '');
  if (!secret) throw new SyncError('auth');
  const remote = createGitHubRepo({ repo, token: secret });
  const info = await remote.getRepo();
  if (!info.private) throw new SyncError('public');
  if (!info.canPush) throw new SyncError('readOnly');
  // An empty repository cannot take blobs; the first sync proves write access there.
  if ((await remote.getHead(info.defaultBranch)) !== null) await remote.checkWrite();
  return repo;
}

export async function connect(input: string, token: string): Promise<void> {
  const repo = await testConnection(input, token);
  const secret = token.trim() || config!.token;
  generation += 1;
  await inFlight;
  // A different repository starts from an empty common history.
  if (config && config.repo !== repo) await configRepo.clear();
  config = { repo, token: secret, enabled: true, lastSyncAt: null };
  await configRepo.setConfig(config);
  publish();
  void syncNow();
}

export async function setSyncEnabled(enabled: boolean): Promise<void> {
  if (!config) return;
  generation += 1;
  config = { ...config, enabled };
  await configRepo.setConfig(config);
  publish();
  if (enabled) void syncNow();
}

export async function disconnect(): Promise<void> {
  generation += 1;
  config = null;
  await configRepo.clear();
  publish();
}

export async function syncNow(): Promise<void> {
  // Failures are shown through the status; nothing to add here.
  await scheduler?.now().catch(() => undefined);
}
