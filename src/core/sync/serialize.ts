import type { DatabaseMeta } from '../model/database';
import type { Asset, ID, Page } from '../model/types';
import type { SnapshotFile } from '../versions/types';

/** File layout of the private notes repository (docs/SYNC.md). */
export const MANIFEST_PATH = 'manifest.json';
export const SYNC_FORMAT = 'daftar-sync';
export const SYNC_SCHEMA = 1;

export const pagePath = (id: ID): string => `pages/${id}.json`;
export const databasePath = (id: ID): string => `databases/${id}.json`;
export const assetBinPath = (id: ID): string => `assets/${id}.bin`;
export const assetMetaPath = (id: ID): string => `assets/${id}.json`;
export const historyPath = (pageId: ID, id: ID): string => `history/${pageId}/${id}.json`;

export type PathKind = 'page' | 'database' | 'assetBin' | 'assetMeta' | 'history';
export interface PathInfo {
  kind: PathKind;
  id: ID;
  /** Owner page of a history entry. */
  pageId?: ID;
}

const ID_RE = '([A-Za-z0-9_-]+)';
const PATTERNS: readonly [PathKind, RegExp][] = [
  ['page', new RegExp(`^pages/${ID_RE}\\.json$`)],
  ['database', new RegExp(`^databases/${ID_RE}\\.json$`)],
  ['assetBin', new RegExp(`^assets/${ID_RE}\\.bin$`)],
  ['assetMeta', new RegExp(`^assets/${ID_RE}\\.json$`)],
  ['history', new RegExp(`^history/${ID_RE}/${ID_RE}\\.json$`)],
];

/** `null` for anything the app does not manage (README, manifest, hand-made files): never touched. */
export function parsePath(path: string): PathInfo | null {
  for (const [kind, re] of PATTERNS) {
    const m = re.exec(path);
    if (!m) continue;
    return kind === 'history' ? { kind, pageId: m[1]!, id: m[2]! } : { kind, id: m[1]! };
  }
  return null;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value !== 'object' || value === null) return value;
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(source).sort()) {
    if (source[key] !== undefined) out[key] = sortKeys(source[key]);
  }
  return out;
}

/** Deterministic JSON (sorted keys, 2 spaces, trailing newline): equal data gives equal bytes and SHA. */
export function stableJson(value: unknown): string {
  return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

export const serializePage = (page: Page): string => stableJson(page);

export function serializeDatabase(meta: DatabaseMeta): string {
  return stableJson({
    ...meta,
    properties: meta.properties.map((p) => ({ ...p, derivedType: undefined })),
  });
}

export function serializeAssetMeta(asset: Omit<Asset, 'blob'>): string {
  const { id, pageId, name, type, size, createdAt } = asset;
  return stableJson({ id, pageId, name, type, size, createdAt });
}

export const serializeSnapshot = (file: SnapshotFile): string => stableJson(file);

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
export const fromUtf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

/** The SHA git itself gives a blob, so local records compare directly with the remote tree. */
export async function gitBlobSha(bytes: Uint8Array): Promise<string> {
  const header = utf8(`blob ${bytes.length}\0`);
  const data = new Uint8Array(header.length + bytes.length);
  data.set(header);
  data.set(bytes, header.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', data));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}
