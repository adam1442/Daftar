import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { describe, expect, it, vi } from 'vitest';
import { getDb } from '@/core/db/dexie';
import type { Page } from '@/core/model/types';
import { registerLiveEditor } from '@/features/editor/liveEditors';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { refreshApp } from './refresh';

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const applied = (page: Page) => ({
  pages: [page],
  removedPages: [],
  databases: [],
  removedDatabases: [],
});

describe('refreshing the running app after a pull', () => {
  it('updates an open editor without saving, and never loses text being typed', async () => {
    await useWorkspaceStore.getState().load();
    const page = useWorkspaceStore.getState().createPage(null, { title: 'open' });
    await useWorkspaceStore.getState().settled();
    const onUpdate = vi.fn();
    const editor = new Editor({ extensions: [StarterKit], content: doc('old'), onUpdate });
    const unregister = registerLiveEditor(page.id, editor);

    const pulled = { ...page, content: doc('pulled'), updatedAt: page.updatedAt + 1 };
    await getDb().pages.put(pulled);
    await refreshApp(applied(pulled));
    expect(editor.getText()).toBe('pulled');
    expect(onUpdate).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().pages[page.id]?.content).toEqual(doc('pulled'));

    useWorkspaceStore.getState().setContent(page.id, () => doc('typing'));
    const later = { ...pulled, content: doc('other device') };
    await getDb().pages.put(later);
    await refreshApp(applied(later));
    const stored = await getDb().pages.toArray();
    expect(stored.find((p) => p.id === page.id)?.content).toEqual(doc('typing'));
    expect(stored.some((p) => JSON.stringify(p.content).includes('other device'))).toBe(true);

    unregister();
    editor.destroy();
  });
});
