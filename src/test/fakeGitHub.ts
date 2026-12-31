import { gitBlobSha, utf8 } from '@/core/sync/serialize';
import { base64ToBytes, bytesToBase64 } from '@/core/io/base64';

/** In-memory GitHub, just enough of the REST API for the sync client. */
export function createFakeGitHub(options: { private?: boolean; token?: string } = {}) {
  const token = options.token ?? 'test-token';
  const blobs = new Map<string, Uint8Array>();
  const trees = new Map<string, Map<string, string>>();
  const commits = new Map<string, { tree: string; parent: string | null; message: string }>();
  let head: string | null = null;
  let counter = 0;

  const state = {
    private: options.private ?? true,
    push: true,
    requests: [] as string[],
    bodies: [] as string[],
    /** Return a Response to override, or throw to simulate a lost connection. */
    intercept: null as null | ((method: string, path: string) => Response | void | Promise<Response | void>),
  };

  const reply = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
    new Response(JSON.stringify(body), { status, headers });
  const putBlob = async (bytes: Uint8Array): Promise<string> => {
    const sha = await gitBlobSha(bytes);
    blobs.set(sha, bytes);
    return sha;
  };
  const putTree = (files: Map<string, string>): string => {
    const sha = `tree${++counter}`;
    trees.set(sha, files);
    return sha;
  };
  const commit = (tree: string, parent: string | null, message: string): string => {
    const sha = `commit${++counter}`;
    commits.set(sha, { tree, parent, message });
    return sha;
  };

  const fetchImpl = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? 'GET';
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
    state.requests.push(`${method} ${path}`);
    if (typeof init.body === 'string') state.bodies.push(init.body);
    const forced = await state.intercept?.(method, path);
    if (forced) return forced;
    if (new Headers(init.headers).get('authorization') !== `Bearer ${token}`) {
      return reply(401, { message: 'Bad credentials' });
    }
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : null;
    if (path === '') {
      return reply(200, { private: state.private, default_branch: 'main', permissions: { push: state.push } });
    }
    if (method === 'PUT' && path.startsWith('/contents/')) {
      const files = new Map([[path.slice(10), await putBlob(base64ToBytes(body.content))]]);
      head = commit(putTree(files), null, body.message);
      return reply(201, {});
    }
    if (head === null) return reply(409, { message: 'Git Repository is empty.' });
    if (method === 'GET' && path === '/git/ref/heads/main') return reply(200, { object: { sha: head } });
    if (method === 'GET' && path.startsWith('/git/commits/')) {
      return reply(200, { tree: { sha: commits.get(path.slice(13))!.tree } });
    }
    if (method === 'GET' && path.startsWith('/git/trees/')) {
      const files = trees.get(path.slice(11))!;
      return reply(200, { tree: [...files].map(([p, sha]) => ({ path: p, sha, type: 'blob' })) });
    }
    if (method === 'GET' && path.startsWith('/git/blobs/')) {
      const bytes = blobs.get(path.slice(11));
      return bytes ? reply(200, { content: bytesToBase64(bytes) }) : reply(404, { message: 'Not Found' });
    }
    if (method === 'POST' && path === '/git/blobs') {
      const bytes = body.encoding === 'base64' ? base64ToBytes(body.content) : utf8(body.content);
      return reply(201, { sha: await putBlob(bytes) });
    }
    if (method === 'POST' && path === '/git/trees') {
      const files = new Map(trees.get(body.base_tree));
      for (const entry of body.tree) {
        if (entry.content !== undefined) files.set(entry.path, await putBlob(utf8(entry.content)));
        else if (entry.sha === null) {
          if (!files.delete(entry.path)) return reply(422, { message: 'deleting a missing path' });
        } else files.set(entry.path, entry.sha);
      }
      return reply(201, { sha: putTree(files) });
    }
    if (method === 'POST' && path === '/git/commits') {
      return reply(201, { sha: commit(body.tree, body.parents[0], body.message) });
    }
    if (method === 'PATCH' && path === '/git/refs/heads/main') {
      if (commits.get(body.sha)!.parent !== head) return reply(422, { message: 'Update is not a fast forward' });
      head = body.sha;
      return reply(200, {});
    }
    return reply(404, { message: 'Not Found' });
  };

  const files = (): Map<string, string> => (head ? trees.get(commits.get(head)!.tree)! : new Map());
  return Object.assign(state, {
    token,
    fetch: fetchImpl as typeof fetch,
    paths: (): string[] => [...files().keys()].sort(),
    text: (path: string): string => new TextDecoder().decode(blobs.get(files().get(path)!)),
    bytes: (path: string): Uint8Array => blobs.get(files().get(path)!)!,
    commitCount: (): number => {
      let n = 0;
      for (let c = head; c; c = commits.get(c)!.parent) n += 1;
      return n;
    },
    head: () => head,
  });
}
