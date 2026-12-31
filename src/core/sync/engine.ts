import { repairTree, isDatabaseMeta } from '../io/bundle';
import { sanitizeDoc } from '../io/sanitize';
import { collectAssetIds } from '../editor/docQuery';
import type { DatabaseMeta } from '../model/database';
import { isPage } from '../model/schema';
import type { ID, Page } from '../model/types';
import { SyncError } from './errors';
import type { RemoteRepo, TreeChange } from './github';
import { conflictCopy, decide, mergeDatabase, worthKeeping } from './merge';
import {
  MANIFEST_PATH,
  SYNC_FORMAT,
  SYNC_SCHEMA,
  assetBinPath,
  assetMetaPath,
  databasePath,
  fromUtf8,
  gitBlobSha,
  pagePath,
  parsePath,
  serializeDatabase,
  serializePage,
  stableJson,
  utf8,
} from './serialize';
import type { LocalChange, LocalEntry, LocalStore, SyncOptions, SyncResult, SyncStateStore } from './types';

export interface SyncDeps {
  remote: RemoteRepo;
  local: LocalStore;
  state: SyncStateStore;
  options: SyncOptions;
}

/** What a path should hold after this sync, on both sides. `null` = absent. */
type Desired = {
  sha: string;
  read(): Promise<Uint8Array>;
  /** JSON created by this run (merge, copy, repair). */
  text?: string;
} | null;

const ATTEMPTS = 4;
const PARALLEL = 4;
const manifestText = stableJson({ format: SYNC_FORMAT, schema: SYNC_SCHEMA });

async function inBatches<T>(items: readonly T[], run: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += PARALLEL) {
    await Promise.all(items.slice(i, i + PARALLEL).map(run));
  }
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(fromUtf8(bytes)) as unknown;
  } catch {
    return undefined;
  }
}

function assetRefs(page: Page): string[] {
  const refs = [...collectAssetIds(page.content)];
  if (page.cover?.startsWith('asset:')) refs.push(page.cover.slice(6));
  return refs;
}

async function textValue(text: string): Promise<NonNullable<Desired>> {
  const bytes = utf8(text);
  return { sha: await gitBlobSha(bytes), text, read: async () => bytes };
}

async function checkManifest(remote: RemoteRepo, sha: string): Promise<void> {
  if (sha === (await gitBlobSha(utf8(manifestText)))) return;
  const value = parseJson(await remote.getBlob(sha)) as { format?: unknown; schema?: unknown } | undefined;
  if (value?.format !== SYNC_FORMAT) throw new SyncError('badRepo', 'foreign manifest.json');
  if (typeof value.schema !== 'number' || value.schema > SYNC_SCHEMA) throw new SyncError('newerSchema');
}

/**
 * One synchronisation. Safe to interrupt anywhere: the commit is atomic, local writes come after it, and
 * the base state is saved last, so a repeated run converges (conflict copies have deterministic ids).
 */
export async function runSync(deps: SyncDeps): Promise<SyncResult> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    const result = await attemptSync(deps);
    if (result) return result;
  }
  throw new SyncError('busy');
}

/** `null` = the branch moved while pushing; nothing was changed locally, so simply start again. */
async function attemptSync({ remote, local, state, options }: SyncDeps): Promise<SyncResult | null> {
  // Checked on every run: a repository that was made public must stop receiving notes.
  const info = await remote.getRepo();
  if (!info.private) throw new SyncError('public');
  if (!info.canPush) throw new SyncError('readOnly');
  const branch = info.defaultBranch;

  let head = await remote.getHead(branch);
  if (head === null) {
    await remote.createFirstFile(MANIFEST_PATH, manifestText);
    head = await remote.getHead(branch);
    if (head === null) throw new SyncError('server', 'repository could not be initialised');
  }

  const epoch = await local.epoch();
  const stored = await state.load();
  const entries = await local.read();
  let base: Record<string, string> =
    stored && stored.repo === options.repo && stored.epoch === epoch ? stored.base : {};

  let treeSha: string | null = null;
  let files: Map<string, string>;
  let needsManifest = false;
  const unchangedRemote = stored?.head === head && stored.clean && Object.keys(base).length > 0;
  if (unchangedRemote) {
    files = new Map(Object.entries(base));
  } else {
    const tree = await remote.getTree(head);
    treeSha = tree.treeSha;
    files = tree.files;
    const manifest = files.get(MANIFEST_PATH);
    if (manifest) await checkManifest(remote, manifest);
    else {
      needsManifest = true; // never synced, recreated or wiped: merge, never delete
      base = {};
    }
  }
  const isPagePath = (p: string): boolean => parsePath(p)?.kind === 'page';
  // An empty workspace next to a remembered full one means lost data, not a mass deletion.
  if (![...entries.keys()].some(isPagePath) && Object.keys(base).some(isPagePath)) base = {};

  const remoteSha = new Map([...files].filter(([path]) => parsePath(path) !== null));
  const blobs = new Map<string, Promise<Uint8Array>>();
  const blob = (sha: string): Promise<Uint8Array> => {
    let hit = blobs.get(sha);
    if (!hit) blobs.set(sha, (hit = remote.getBlob(sha)));
    return hit;
  };
  const fromRemote = (path: string): Desired => {
    const sha = remoteSha.get(path);
    return sha === undefined ? null : { sha, read: () => blob(sha) };
  };
  const fromLocal = (path: string): Desired => entries.get(path) ?? null;

  const desired = new Map<string, Desired>();
  const ignored = new Set<string>(); // unreadable remote files: neither side is touched
  let conflicts = 0;

  // ---- first meeting of a fresh install with existing notes ----
  const firstSync = Object.keys(base).length === 0;
  const localPages = async (): Promise<Page[]> => {
    const pages: Page[] = [];
    for (const [path, entry] of entries) {
      if (isPagePath(path)) pages.push(parseJson(await entry.read()) as Page);
    }
    return pages;
  };
  const dropped = new Set<string>();
  if (firstSync && [...remoteSha.keys()].some(isPagePath)) {
    for (const id of options.discardable(await localPages())) {
      if (!remoteSha.has(pagePath(id))) dropped.add(pagePath(id));
    }
    if ([...entries.keys()].some((p) => isPagePath(p) && !dropped.has(p))) await local.backup();
  }

  const paths = new Set([...entries.keys(), ...remoteSha.keys(), ...Object.keys(base)]);
  const contested: string[] = [];
  for (const path of paths) {
    if (parsePath(path) === null) continue;
    if (dropped.has(path)) {
      desired.set(path, null);
      continue;
    }
    if (entries.get(path)?.unreadable) {
      ignored.add(path);
      continue;
    }
    const choice = decide(entries.get(path)?.sha, remoteSha.get(path), base[path]);
    if (choice === 'conflict') contested.push(path);
    else desired.set(path, choice === 'remote' ? fromRemote(path) : fromLocal(path));
  }

  // Fetch every incoming JSON file up front (a few at a time).
  await inBatches(
    [...desired]
      .filter(([p, d]) => d !== null && d.sha !== entries.get(p)?.sha && parsePath(p)?.kind !== 'assetBin')
      .map(([, d]) => d!),
    async (d) => {
      await d.read();
    },
  );

  // ---- both sides changed ----
  for (const path of contested) {
    const kind = parsePath(path)!.kind;
    const mine = entries.get(path) as LocalEntry;
    const theirs = fromRemote(path)!;
    if (kind === 'page') {
      const a = parseJson(await mine.read()) as Page;
      const b = parseJson(await theirs.read());
      if (!isPage(b) || pagePath(b.id) !== path) {
        ignored.add(path);
        continue;
      }
      const mineWins = a.updatedAt > b.updatedAt;
      const [winner, loser] = mineWins ? [a, b] : [b, a];
      desired.set(path, mineWins ? mine : theirs);
      if (worthKeeping(loser, winner)) {
        const loserSha = mineWins ? theirs.sha : mine.sha;
        const id = `c${(await gitBlobSha(utf8(`${loser.id}:${loserSha}`))).slice(0, 11)}`;
        const copy = conflictCopy(loser, id, options.copyTitle(loser.title));
        const copyPath = pagePath(id);
        // A repeated run must not overwrite a copy the user may have edited since.
        if (!entries.has(copyPath) && !remoteSha.has(copyPath)) {
          desired.set(copyPath, await textValue(serializePage(copy)));
          conflicts += 1;
        }
      }
    } else if (kind === 'database') {
      const a = parseJson(await mine.read()) as DatabaseMeta;
      const b = parseJson(await theirs.read());
      if (!isDatabaseMeta(b) || databasePath(b.pageId) !== path) {
        ignored.add(path);
        continue;
      }
      const old = base[path]
        ? (parseJson(await blob(base[path]!).catch(() => new Uint8Array())) as DatabaseMeta | undefined)
        : undefined;
      desired.set(path, await textValue(serializeDatabase(mergeDatabase(old, a, b))));
    } else {
      desired.set(path, theirs); // attachments and history entries are immutable
    }
  }

  // ---- validate and sanitise what is coming in ----
  const pages = new Map<ID, Page>();
  for (const [path, value] of desired) {
    const info2 = parsePath(path)!;
    if (value === null || (info2.kind !== 'page' && info2.kind !== 'database')) continue;
    const incoming = value.sha !== entries.get(path)?.sha;
    const parsed = parseJson(await value.read());
    if (info2.kind === 'database') {
      if (incoming && !(isDatabaseMeta(parsed) && parsed.pageId === info2.id)) ignored.add(path);
      continue;
    }
    if (incoming) {
      if (!isPage(parsed) || parsed.id !== info2.id) {
        ignored.add(path);
        continue;
      }
      if (parsed.content !== null) {
        const clean = sanitizeDoc(parsed.content);
        if (clean.removed > 0) {
          const safe = { ...parsed, content: clean.doc };
          desired.set(path, await textValue(serializePage(safe)));
          pages.set(info2.id, safe);
          continue;
        }
      }
    }
    pages.set(info2.id, parsed as Page);
  }

  // ---- integrity: edits keep what they depend on alive ----
  const revive = (path: string): Desired => {
    if (desired.get(path) !== null || dropped.has(path)) return null;
    const value = fromLocal(path) ?? fromRemote(path);
    if (value) desired.set(path, value);
    return value;
  };
  const queue = [...pages.values()];
  for (let i = 0; i < queue.length; i += 1) {
    const page = queue[i]!;
    if (page.parentId !== null && !pages.has(page.parentId)) {
      const value = revive(pagePath(page.parentId));
      if (value) {
        const parent = parseJson(await value.read()) as Page;
        pages.set(parent.id, parent);
        queue.push(parent);
      }
    }
    if (page.kind === 'database') revive(databasePath(page.id));
    for (const assetId of assetRefs(page)) {
      revive(assetMetaPath(assetId));
      revive(assetBinPath(assetId));
    }
  }
  // History of a page that survived although one side had deleted it.
  const survivors = new Set(
    [...pages.keys()].filter((id) => {
      const p = pagePath(id);
      return base[p] !== undefined && (!entries.has(p) || !remoteSha.has(p));
    }),
  );
  if (survivors.size > 0) {
    for (const path of paths) {
      const info2 = parsePath(path);
      if (info2?.kind === 'history' && survivors.has(info2.pageId!)) revive(path);
    }
  }
  // Concurrent moves can form a cycle; a deleted parent can leave an orphan.
  for (const page of repairTree([...pages.values()])) {
    if (page !== pages.get(page.id)) desired.set(pagePath(page.id), await textValue(serializePage(page)));
  }

  // ---- push ----
  const toPush: { path: string; value: Desired }[] = [];
  const toPull: { path: string; value: Desired }[] = [];
  for (const [path, value] of desired) {
    if (ignored.has(path)) continue;
    if (value?.sha !== remoteSha.get(path)) toPush.push({ path, value });
    if (value?.sha !== entries.get(path)?.sha) toPull.push({ path, value });
  }

  let newHead = head;
  if (toPush.length > 0 || needsManifest) {
    const changes: TreeChange[] = needsManifest
      ? [{ path: MANIFEST_PATH, content: { text: manifestText } }]
      : [];
    for (const { path, value } of toPush) {
      if (value === null) changes.push({ path, content: null });
      else {
        const bytes = await value.read();
        changes.push({
          path,
          content: path.endsWith('.bin') ? { bytes } : { text: fromUtf8(bytes) },
        });
      }
    }
    treeSha ??= (await remote.getTree(head)).treeSha;
    newHead = await remote.createCommit({
      parent: head,
      baseTree: treeSha,
      changes,
      message: `sync: ${changes.length} file(s)`,
    });
    if (!(await remote.updateRef(branch, newHead))) return null;
  }

  // ---- apply locally ----
  const incoming: LocalChange[] = [];
  await inBatches(toPull, async ({ path, value }) => {
    incoming.push({
      path,
      bytes: value === null ? null : await value.read(),
      expected: entries.get(path),
    });
  });
  const skipped = incoming.length > 0 ? await local.apply(incoming) : new Set<string>();

  const nextBase: Record<string, string> = {};
  for (const [path, value] of desired) {
    const keepOld = skipped.has(path) || ignored.has(path);
    const sha = keepOld ? base[path] : value?.sha;
    if (sha !== undefined) nextBase[path] = sha;
  }
  await state.save({
    repo: options.repo,
    epoch,
    head: newHead,
    base: nextBase,
    clean: skipped.size === 0 && ignored.size === 0,
  });

  return {
    pushed: toPush.length,
    pulled: incoming.length - skipped.size,
    conflicts,
    skipped: skipped.size + ignored.size,
  };
}
