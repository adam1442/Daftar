import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialUpdateState, useUpdateStore } from '@/store/updateStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { checkNow, installUpdate, startUpdateChecks, LAST_CHECK_KEY } from './controller';
import { UpdatePanel } from './UpdatePanel';

const native = vi.hoisted(() => ({
  download: vi.fn(),
  apply: vi.fn(),
  openInBrowser: vi.fn(async () => undefined),
}));

vi.mock('@/platform', () => ({
  platform: {
    kind: 'windows',
    updates: native,
    runtimeInfo: async () => ({ version: '1.0.0' }),
  },
}));

const release = {
  tag_name: 'v1.1.0',
  body: '## New\n- Faster <script>alert(1)</script>',
  assets: [{ name: 'Daftar-1.1.0-win-x64-portable.zip' }, { name: 'SHA256SUMS.txt' }],
};

describe('in-app update', () => {
  const settled = vi.fn(async () => undefined);
  const originalSettled = useWorkspaceStore.getState().settled;

  beforeEach(() => {
    localStorage.clear();
    useUpdateStore.setState(initialUpdateState, true);
    useSettingsStore.setState({ language: 'en' });
    useUiStore.setState({ toasts: [] });
    useWorkspaceStore.setState({ settled });
    native.download.mockReset().mockResolvedValue(undefined);
    native.apply.mockReset().mockResolvedValue('restarting');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(release), { status: 200 })),
    );
  });

  afterEach(() => {
    cleanup();
    useWorkspaceStore.setState({ settled: originalSettled });
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('checks manually, shows the notes as text and installs after saving', async () => {
    const user = userEvent.setup();
    const { container } = render(<UpdatePanel version="1.0.0" />);
    await user.click(screen.getByRole('button', { name: 'Check for updates' }));
    expect(await screen.findByText(/Faster/)).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Update now' }));
    await waitFor(() => expect(native.apply).toHaveBeenCalled());
    expect(native.download).toHaveBeenCalledWith('1.1.0', expect.any(Function));
    // Saved before the download and again right before installing.
    expect(settled).toHaveBeenCalledTimes(2);
    expect(settled.mock.invocationCallOrder[1]!).toBeLessThan(
      native.apply.mock.invocationCallOrder[0]!,
    );
  });

  it('keeps the package when Android asks for permission', async () => {
    native.apply.mockResolvedValueOnce('permission');
    await checkNow(true);
    await installUpdate();
    expect(useUpdateStore.getState()).toMatchObject({ phase: 'ready', needsPermission: true });
    await installUpdate();
    expect(native.download).toHaveBeenCalledTimes(1);
    expect(native.apply).toHaveBeenCalledTimes(2);
  });

  it('shows a clear error and does not install a bad download', async () => {
    native.download.mockRejectedValueOnce('checksum');
    render(<UpdatePanel version="1.0.0" />);
    await checkNow(true);
    await installUpdate();
    expect((await screen.findByRole('alert')).textContent).toMatch(/damaged/);
    expect(native.apply).not.toHaveBeenCalled();
  });

  it('does not start when saving fails', async () => {
    settled.mockRejectedValueOnce(new Error('quota'));
    await checkNow(true);
    await installUpdate();
    expect(useUpdateStore.getState().error).toBe('save');
    expect(native.download).not.toHaveBeenCalled();
  });

  it('does not start when the last edit could not be written', async () => {
    await checkNow(true);
    useWorkspaceStore.setState({ saveState: 'error' });
    await installUpdate();
    useWorkspaceStore.setState({ saveState: 'idle' });
    expect(useUpdateStore.getState().error).toBe('save');
    expect(native.download).not.toHaveBeenCalled();
  });

  it('notifies from the automatic check once a day', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stop = startUpdateChecks();
    await vi.advanceTimersByTimeAsync(11_000);
    await waitFor(() => expect(useUiStore.getState().toasts).toHaveLength(1));
    expect(localStorage.getItem(LAST_CHECK_KEY)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(3 * 60 * 60 * 1000);
    expect(fetch).toHaveBeenCalledTimes(1);
    stop();
  });
});
