import { useEffect } from 'react';
import { tourSeen } from '@/features/onboarding/Tour';
import { useDatabaseStore } from '@/store/databaseStore';
import { useRecentStore } from '@/store/recentStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { installUnloadFlush, useWorkspaceStore } from '@/store/workspaceStore';

export const NARROW_QUERY = '(max-width: 768px)';

/** Settings first (the seed content depends on the language), then pages and databases. */
async function boot(): Promise<void> {
  await useSettingsStore.getState().hydrate();
  await useUiStore.getState().hydrate();
  if (window.matchMedia(NARROW_QUERY).matches) useUiStore.getState().setSidebarOpen(false);
  await useWorkspaceStore.getState().load();
  await useDatabaseStore.getState().load();
  void useRecentStore.getState().hydrate();
  if (useWorkspaceStore.getState().firstRunPageId && !tourSeen()) {
    useUiStore.getState().setTourOpen(true);
  }
}

let started: Promise<void> | null = null;

export function useBoot(): void {
  const ready = useWorkspaceStore((s) => s.status === 'ready');

  useEffect(() => {
    started ??= boot().catch(() => {
      // The stores report their own failures (status / toasts).
    });
    return installUnloadFlush();
  }, []);

  // Search index, backups, reminders: never delay the first paint.
  useEffect(() => {
    if (!ready) return undefined;
    let stop: (() => void) | undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      void import('@/features/system/background').then((m) => {
        if (!cancelled) stop = m.startBackground();
      });
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stop?.();
    };
  }, [ready]);
}
