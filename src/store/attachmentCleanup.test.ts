import { describe, expect, it } from 'vitest';
import { assetRepo } from '@/core/repo/assetRepo';
import { useWorkspaceStore } from './workspaceStore';

const attachment = (assetId: string) => ({
  type: 'doc',
  content: [{ type: 'fileAttachment', attrs: { assetId, name: 'a', size: 1, mime: 'x/y' } }],
});

describe('attachment lifecycle', () => {
  it('keeps a shared attachment until the last page using it is deleted', async () => {
    const ws = useWorkspaceStore.getState();
    await ws.load();
    const first = ws.createPage(null, {}).id;
    await assetRepo.put({
      id: 'shared',
      pageId: first,
      name: 'a',
      type: 'x/y',
      size: 1,
      blob: new Blob(['a']),
      createdAt: 1,
    });
    useWorkspaceStore.getState().setContent(first, () => attachment('shared'));
    await useWorkspaceStore.getState().flushContent();
    const copy = useWorkspaceStore.getState().duplicatePage(first);
    if (!copy) throw new Error('not duplicated');

    useWorkspaceStore.getState().deletePermanently(first);
    await useWorkspaceStore.getState().settled();
    expect(await assetRepo.get('shared')).toBeDefined();
  });
});
