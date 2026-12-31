import { stableJson } from '@/core/sync/serialize';
import type { ID, Page } from '@/core/model/types';
import { buildWelcomePages } from '@/store/seed';

function textOf(node: unknown): string {
  if (typeof node !== 'object' || node === null) return '';
  const { text, content } = node as { text?: unknown; content?: unknown };
  const own = typeof text === 'string' ? text : '';
  return own + (Array.isArray(content) ? content.map(textOf).join('\n') : '');
}

const fingerprint = (p: Page): string => stableJson([p.title, p.icon, textOf(p.content).trim()]);

/**
 * First-run pages the user never touched (either language). A device that joins existing notes drops
 * them, so the welcome pages do not pile up once per device. A page with any other child is kept.
 */
export function pristineSeedIds(pages: readonly Page[]): ID[] {
  const seeds = new Set(
    (['fa', 'en'] as const).flatMap((lang) => buildWelcomePages(lang, 0).pages.map(fingerprint)),
  );
  const drop = new Set(
    pages
      .filter(
        (p) =>
          seeds.has(fingerprint(p)) &&
          p.kind === 'page' &&
          !p.isFavorite &&
          p.cover === null &&
          p.archivedAt === null &&
          Object.keys(p.props).length === 0,
      )
      .map((p) => p.id),
  );
  for (let changed = true; changed; ) {
    changed = false;
    for (const page of pages) {
      if (page.parentId !== null && !drop.has(page.id) && drop.delete(page.parentId)) changed = true;
    }
  }
  return [...drop];
}
