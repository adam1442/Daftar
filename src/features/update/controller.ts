import { checkForUpdate, shouldAutoCheck } from '@/core/update/check';
import { platform } from '@/platform';
import { UPDATE_ERRORS, type UpdateErrorCode } from '@/platform/types';
import { flushUi, useUiStore } from '@/store/uiStore';
import { useUpdateStore } from '@/store/updateStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

export const LAST_CHECK_KEY = 'daftar.update.lastCheck';
const FIRST_CHECK_DELAY_MS = 10_000;

const state = useUpdateStore.getState;
const set = useUpdateStore.setState;

/** A check or a new download must not interrupt work that is already under way. */
const busy = (): boolean => ['checking', 'downloading', 'installing'].includes(state().phase);

function lastCheck(): number | null {
  try {
    const value = Number(localStorage.getItem(LAST_CHECK_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

async function currentVersion(): Promise<string | null> {
  return (await platform.runtimeInfo().catch(() => null))?.version ?? null;
}

/** `manual` reports every outcome; an automatic check stays silent unless there is an update. */
export async function checkNow(manual: boolean, now = Date.now()): Promise<void> {
  if (!platform.updates || busy() || state().phase === 'ready') return;
  const before = state();
  const version = await currentVersion();
  if (!version || busy()) return;
  try {
    localStorage.setItem(LAST_CHECK_KEY, String(now));
  } catch {
    // Without storage the next start simply checks again.
  }
  set({ phase: 'checking', error: null });
  const result = await checkForUpdate(version);
  if (result.kind === 'available') {
    set({ phase: 'available', release: result.release, error: null, progress: null });
    if (!manual) {
      useUiStore.getState().pushToast({
        key: 'update.toast',
        params: { value: result.release.version },
        tone: 'info',
        action: {
          labelKey: 'update.toast.view',
          run: () => {
            set({ reveal: true });
            useUiStore.getState().setSettingsOpen(true);
          },
        },
      });
    }
  } else if (result.kind === 'current') {
    set({ phase: 'current', release: null });
  } else {
    // Keep an already known release on screen.
    set({
      phase: before.release ? 'available' : 'idle',
      error: manual ? result.error : null,
    });
  }
}

/** Everything typed so far reaches the database before the app is replaced. */
async function flushAll(): Promise<void> {
  const workspace = useWorkspaceStore.getState();
  await workspace.settled();
  await flushUi();
  // Failed writes are reported through the store, not thrown by `settled()`.
  const after = useWorkspaceStore.getState();
  if (after.saveState === 'error' || Object.keys(after.pages).some((id) => after.isDirty(id))) {
    throw new Error('unsaved');
  }
}

const errorCode = (error: unknown, fallback: UpdateErrorCode): UpdateErrorCode => {
  const text = error instanceof Error ? error.message : String(error);
  return UPDATE_ERRORS.find((code) => code === text) ?? fallback;
};

async function apply(): Promise<void> {
  const updates = platform.updates;
  if (!updates) return;
  set({ phase: 'installing', error: null, needsPermission: false });
  try {
    await flushAll();
  } catch {
    set({ phase: 'ready', error: 'save' });
    return;
  }
  try {
    const outcome = await updates.apply();
    // `restarting`: the process is about to exit; stay in "installing".
    if (outcome !== 'restarting')
      set({ phase: 'ready', needsPermission: outcome === 'permission' });
  } catch (error) {
    // The native side keeps nothing usable after a failed apply: offer a fresh download.
    set({ phase: 'available', error: errorCode(error, 'apply') });
  }
}

/** The one-button update: download, verify, save pending edits, install. */
export async function installUpdate(): Promise<void> {
  const updates = platform.updates;
  const release = state().release;
  if (!updates || !release || busy()) return;
  if (state().phase === 'ready') return apply();
  set({ phase: 'downloading', error: null, progress: null });
  try {
    await flushAll();
  } catch {
    set({ phase: 'available', error: 'save' });
    return;
  }
  try {
    await updates.download(release.version, (received, total) => {
      set({ progress: total > 0 ? Math.min(1, received / total) : null });
    });
  } catch (error) {
    set({ phase: 'available', error: errorCode(error, 'network') });
    return;
  }
  await apply();
}

/** Automatic check: shortly after start and when the app comes back, at most once a day. */
export function startUpdateChecks(): () => void {
  if (!platform.updates) return () => undefined;
  const maybe = (): void => {
    if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
    if (shouldAutoCheck(lastCheck(), Date.now())) void checkNow(false);
  };
  const timer = setTimeout(maybe, FIRST_CHECK_DELAY_MS);
  // A window left open for days still gets its daily check.
  const interval = setInterval(maybe, 60 * 60 * 1000);
  document.addEventListener('visibilitychange', maybe);
  return () => {
    clearTimeout(timer);
    clearInterval(interval);
    document.removeEventListener('visibilitychange', maybe);
  };
}
