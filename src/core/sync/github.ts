import { base64ToBytes, bytesToBase64 } from '../io/base64';
import { SyncError } from './errors';

/** Minimal GitHub REST client (Git Data API). No git binary is needed on the device. */
export interface RepoInfo {
  private: boolean;
  canPush: boolean;
  defaultBranch: string;
}

export interface TreeChange {
  path: string;
  /** `null` deletes the path. Text is inlined in the tree request; binary becomes a blob first. */
  content: { text: string } | { bytes: Uint8Array } | null;
}

export interface RemoteTree {
  treeSha: string;
  /** path -> blob SHA */
  files: Map<string, string>;
}

export interface RemoteRepo {
  getRepo(): Promise<RepoInfo>;
  /** `null` when the repository has no commit yet. */
  getHead(branch: string): Promise<string | null>;
  /** First commit of an empty repository (the Git Data API answers 409 there). */
  createFirstFile(path: string, text: string): Promise<void>;
  /** Proves the token may write, without changing anything visible. */
  checkWrite(): Promise<void>;
  getTree(commitSha: string): Promise<RemoteTree>;
  getBlob(sha: string): Promise<Uint8Array>;
  createCommit(input: {
    parent: string;
    baseTree: string;
    changes: readonly TreeChange[];
    message: string;
  }): Promise<string>;
  /** `false` when the update is not a fast-forward (another device pushed first). */
  updateRef(branch: string, sha: string): Promise<boolean>;
}

export interface GitHubOptions {
  /** `owner/name` */
  repo: string;
  token: string;
  fetch?: typeof fetch;
  /** Downloads kept across runs, so a rate-limited first pull resumes instead of starting over. */
  blobCache?: Map<string, Uint8Array>;
}

/** Accepts `owner/name`, an https URL or an ssh URL; `null` when it is none of these. */
export function parseRepoInput(input: string): string | null {
  const cleaned = input
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '')
    .replace(/^git@github\.com:/i, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '');
  return /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/.test(cleaned) && !/\/\.{1,2}$/.test(cleaned)
    ? cleaned
    : null;
}

const API = 'https://api.github.com';
const TREE_BATCH = 100;

interface Reply {
  status: number;
  body: unknown;
}

export function createGitHubRepo({
  repo,
  token,
  fetch: fetchImpl,
  blobCache,
}: GitHubOptions): RemoteRepo {
  const doFetch = fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  /** Returns 2xx replies and the statuses listed in `allow`; everything else throws a SyncError. */
  async function call(
    method: string,
    path: string,
    body?: unknown,
    allow: readonly number[] = [],
  ): Promise<Reply> {
    let response: Response;
    let data: unknown = null;
    try {
      response = await doFetch(`${API}/repos/${repo}${path}`, {
        method,
        cache: 'no-store', // GitHub marks reads as cacheable for 60 s; a stale ref would break sync
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const text = await response.text();
      data = text ? (JSON.parse(text) as unknown) : null;
    } catch {
      throw new SyncError('offline');
    }
    const { status } = response;
    if (response.ok || allow.includes(status)) return { status, body: data };
    const message = String((data as { message?: unknown } | null)?.message ?? status);
    const remaining = response.headers.get('x-ratelimit-remaining');
    const retryAfter = Number(response.headers.get('retry-after'));
    if (status === 429 || (status === 403 && (remaining === '0' || retryAfter > 0 || /rate limit/i.test(message)))) {
      const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
      const retryAt = retryAfter > 0 ? Date.now() + retryAfter * 1000 : reset || Date.now() + 60_000;
      throw new SyncError('rateLimit', message, retryAt);
    }
    if (status === 401) throw new SyncError('auth', message);
    if (status === 403) throw new SyncError('readOnly', message);
    if (status === 404) throw new SyncError('notFound', message);
    throw new SyncError('server', `${status}: ${message}`);
  }

  const get = async <T>(path: string): Promise<T> => (await call('GET', path)).body as T;
  const post = async <T>(path: string, body: unknown): Promise<T> =>
    (await call('POST', path, body)).body as T;

  interface TreeReply {
    truncated?: boolean;
    tree: { path: string; type: string; sha: string }[];
  }

  /** Used only when the recursive listing is truncated: a partial tree would look like deletions. */
  async function walk(treeSha: string, prefix: string, into: Map<string, string>): Promise<void> {
    const reply = await get<TreeReply>(`/git/trees/${treeSha}`);
    if (reply.truncated) throw new SyncError('server', 'tree too large');
    for (const entry of reply.tree) {
      if (entry.type === 'tree') await walk(entry.sha, `${prefix}${entry.path}/`, into);
      else if (entry.type === 'blob') into.set(prefix + entry.path, entry.sha);
    }
  }

  const createBlob = async (bytes: Uint8Array): Promise<string> =>
    (await post<{ sha: string }>('/git/blobs', { content: bytesToBase64(bytes), encoding: 'base64' })).sha;

  return {
    getRepo: async () => {
      const r = await get<{ private: boolean; default_branch: string; permissions?: { push?: boolean } }>('');
      return { private: r.private, canPush: r.permissions?.push !== false, defaultBranch: r.default_branch };
    },
    getHead: async (branch) => {
      const reply = await call('GET', `/git/ref/heads/${branch}`, undefined, [404, 409]);
      if (reply.status !== 200) return null;
      return (reply.body as { object: { sha: string } }).object.sha;
    },
    createFirstFile: async (path, text) => {
      await call('PUT', `/contents/${path}`, {
        message: 'sync: initialise',
        content: bytesToBase64(new TextEncoder().encode(text)),
      });
    },
    checkWrite: async () => {
      // An unreferenced blob: invisible, garbage-collected by GitHub. 409 = empty repo (checked on init).
      await call('POST', '/git/blobs', { content: '', encoding: 'utf-8' }, [409]);
    },
    getTree: async (commitSha) => {
      const commit = await get<{ tree: { sha: string } }>(`/git/commits/${commitSha}`);
      const treeSha = commit.tree.sha;
      const reply = await get<TreeReply>(`/git/trees/${treeSha}?recursive=1`);
      const files = new Map<string, string>();
      if (reply.truncated) await walk(treeSha, '', files);
      else for (const e of reply.tree) if (e.type === 'blob') files.set(e.path, e.sha);
      return { treeSha, files };
    },
    getBlob: async (sha) => {
      const cached = blobCache?.get(sha);
      if (cached) return cached;
      const blob = await get<{ content: string }>(`/git/blobs/${sha}`);
      const bytes = base64ToBytes(blob.content.replace(/\s/g, ''));
      blobCache?.set(sha, bytes);
      return bytes;
    },
    createCommit: async ({ parent, baseTree, changes, message }) => {
      let tree = baseTree;
      for (let i = 0; i < changes.length; i += TREE_BATCH) {
        const entries: Record<string, unknown>[] = [];
        for (const { path, content } of changes.slice(i, i + TREE_BATCH)) {
          const base = { path, mode: '100644', type: 'blob' };
          if (content === null) entries.push({ ...base, sha: null });
          else if ('text' in content) entries.push({ ...base, content: content.text });
          else entries.push({ ...base, sha: await createBlob(content.bytes) });
        }
        tree = (await post<{ sha: string }>('/git/trees', { base_tree: tree, tree: entries })).sha;
      }
      return (await post<{ sha: string }>('/git/commits', { message, tree, parents: [parent] })).sha;
    },
    updateRef: async (branch, sha) => {
      const reply = await call('PATCH', `/git/refs/heads/${branch}`, { sha, force: false }, [409, 422]);
      return reply.status === 200;
    },
  };
}
