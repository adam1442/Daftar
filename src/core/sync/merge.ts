import type { DatabaseMeta } from '../model/database';
import type { ID, Page } from '../model/types';
import { stableJson } from './serialize';

export type Decision = 'same' | 'local' | 'remote' | 'conflict';

/**
 * Three-way decision for one path from blob SHAs (`undefined` = the file does not exist).
 * With an empty base nothing is ever read as a deletion. An edit always beats a delete.
 */
export function decide(local?: string, remote?: string, base?: string): Decision {
  if (local === remote) return 'same';
  if (local === base) return 'remote';
  if (remote === base) return 'local';
  if (local === undefined) return 'remote';
  if (remote === undefined) return 'local';
  return 'conflict';
}

/** Does the losing version hold anything a user would miss? (Order, favourite and dates do not.) */
export function worthKeeping(loser: Page, winner: Page): boolean {
  const essence = (p: Page): string =>
    stableJson([p.title, p.icon, p.cover, p.content ?? null, p.props]);
  return essence(loser) !== essence(winner);
}

export function conflictCopy(loser: Page, id: ID, title: string): Page {
  const copy: Page = {
    ...loser,
    id,
    title,
    // A database page without its schema would be broken: keep the copy as an ordinary page.
    kind: 'page',
    isFavorite: false,
    createdAt: loser.updatedAt,
  };
  delete copy.locked;
  return copy;
}

/** Three-way merge of a list of items with ids; `mine` wins when both sides changed the same item. */
function mergeById<T>(
  base: readonly T[] | undefined,
  mine: readonly T[],
  theirs: readonly T[],
  idOf: (item: T) => string,
): T[] {
  const index = (list: readonly T[]) => new Map(list.map((i) => [idOf(i), i]));
  const b = index(base ?? []);
  const m = index(mine);
  const t = index(theirs);
  const json = (v: T | undefined): string | undefined => (v === undefined ? undefined : stableJson(v));
  const out: T[] = [];
  for (const id of new Set([...m.keys(), ...t.keys()])) {
    const choice = decide(json(m.get(id)), json(t.get(id)), json(b.get(id)));
    const item = choice === 'remote' ? t.get(id) : m.get(id);
    if (item !== undefined) out.push(item);
  }
  return out;
}

export function mergeDatabase(
  base: DatabaseMeta | undefined,
  local: DatabaseMeta,
  remote: DatabaseMeta,
): DatabaseMeta {
  const templates = mergeById(base?.templates, local.templates ?? [], remote.templates ?? [], (x) => x.id);
  return {
    pageId: local.pageId,
    properties: mergeById(base?.properties, local.properties, remote.properties, (x) => x.id),
    views: mergeById(base?.views, local.views, remote.views, (x) => x.id),
    ...(templates.length > 0 ? { templates } : {}),
  };
}
