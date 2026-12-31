import type { JSONContent } from '@tiptap/core';
import { newId } from '@/core/model/ids';
import type { Page } from '@/core/model/types';
import { pageRepo } from '@/core/repo/pageRepo';
import { conflictCopy } from '@/core/sync/merge';
import type { Applied } from '@/core/sync/localStore';
import { stableJson } from '@/core/sync/serialize';
import { getLiveEditor } from '@/features/editor/liveEditors';
import { translate } from '@/i18n';
import { historyOf, useDatabaseStore } from '@/store/databaseStore';
import { useLinkStore } from '@/store/linkStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

export const copyTitle = (title: string): string =>
  translate(useSettingsStore.getState().language, 'sync.conflictTitle', { title });

/** Replaces the document of a mounted editor without triggering autosave, keeping the caret. */
function refreshEditor(page: Page): void {
  const editor = getLiveEditor(page.id);
  if (!editor) return;
  const next = (page.content ?? { type: 'doc', content: [{ type: 'paragraph' }] }) as JSONContent;
  if (stableJson(editor.getJSON()) === stableJson(next)) return;
  const { from, to } = editor.state.selection;
  editor
    .chain()
    .command(({ tr }) => {
      tr.setMeta('addToHistory', false);
      return true;
    })
    .setContent(next, false)
    .run();
  const end = editor.state.doc.content.size;
  editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
}

/** Brings the running app in line with what a sync just wrote to IndexedDB. */
export async function refreshApp(applied: Applied): Promise<void> {
  const workspace = useWorkspaceStore.getState();
  // Typed into while the sync was writing: the typed version stays, the incoming one becomes a copy.
  const raced = applied.pages.filter((p) => workspace.isDirty(p.id));
  const clean = applied.pages.filter((p) => !raced.includes(p));
  const copies = raced.map((p) => conflictCopy(p, newId(), copyTitle(p.title)));

  workspace.applyLocal([...clean, ...copies], applied.removedPages);
  for (const page of clean) refreshEditor(page);

  if (applied.databases.length + applied.removedDatabases.length + applied.pages.length > 0) {
    useDatabaseStore.setState((state) => {
      const metas = { ...state.metas };
      for (const meta of applied.databases) metas[meta.pageId] = meta;
      for (const id of applied.removedDatabases) delete metas[id];
      return { metas };
    });
    // An undo step recorded before the pull would revert the other device's changes.
    const touched = new Set([
      ...applied.databases.map((m) => m.pageId),
      ...applied.pages.flatMap((p) => (p.parentId ? [p.parentId] : [])),
    ]);
    for (const id of touched) historyOf(id).clear();
  }

  if (raced.length > 0) {
    await workspace.settled();
    const current = useWorkspaceStore.getState().pages;
    await pageRepo.putMany([...copies, ...raced.flatMap((p) => current[p.id] ?? [])]);
  }
  if (applied.pages.length + applied.removedPages.length > 0) {
    await useLinkStore.getState().load();
  }
}
