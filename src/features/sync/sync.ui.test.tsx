import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSyncConfigRepo } from '@/core/sync/configRepo';
import { getDb } from '@/core/db/dexie';
import { createFakeGitHub } from '@/test/fakeGitHub';
import { buildWelcomePages } from '@/store/seed';
import { useSettingsStore } from '@/store/settingsStore';
import { useSyncStore } from '@/store/syncStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { startSync } from './controller';
import { pristineSeedIds } from './pristineSeed';
import { SyncIndicator } from './SyncIndicator';
import { SyncSettings } from './SyncSettings';

describe('sync UI', () => {
  beforeEach(() => useSettingsStore.setState({ language: 'en' }));

  it('rejects a public repository, then connects, syncs and disconnects', async () => {
    const gh = createFakeGitHub({ private: false });
    vi.stubGlobal('fetch', gh.fetch);
    await useWorkspaceStore.getState().load();
    const stop = startSync();
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <SyncSettings />
        <SyncIndicator />
      </TooltipProvider>,
    );
    await user.type(screen.getByLabelText(/Private repository/), 'me/notes');
    await user.type(screen.getByLabelText('Access token'), gh.token);
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    expect(await screen.findByText(/repository is public/)).toBeInTheDocument();
    expect(useSyncStore.getState().repo).toBeNull();

    gh.private = true;
    await user.click(screen.getByRole('button', { name: 'Connect' }));
    await waitFor(() => expect(useSyncStore.getState().lastSyncAt).not.toBeNull(), { timeout: 4000 });
    expect(gh.paths().filter((p) => p.startsWith('pages/'))).toHaveLength(3);
    expect(screen.getByLabelText('Access token')).toHaveValue('');
    expect(document.body.innerHTML).not.toContain(gh.token);

    // A change made elsewhere reaches the open app.
    const first = Object.values(useWorkspaceStore.getState().pages)[0]!;
    await getDb().pages.put({ ...first, title: 'renamed', updatedAt: Date.now() });
    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    await waitFor(() => expect(gh.text(`pages/${first.id}.json`)).toContain('renamed'));

    await user.click(screen.getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(useSyncStore.getState().status).toBe('off'));
    expect(await createSyncConfigRepo().getConfig()).toBeNull();
    stop();
    vi.unstubAllGlobals();
  });

  it('recognises only untouched welcome pages', () => {
    const seed = buildWelcomePages('fa', 123).pages;
    expect(pristineSeedIds(seed)).toHaveLength(3);
    const [root, child, other] = seed;
    const edited = [root!, { ...child!, title: 'mine' }, other!];
    expect(pristineSeedIds(edited)).toEqual([other!.id]);
  });
});
