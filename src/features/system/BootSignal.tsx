import { useEffect } from 'react';
import { useWorkspaceStore } from '@/store/workspaceStore';

declare global {
  interface Window {
    /** Installed by the inline startup guard in index.html. */
    __daftarBoot?: { ready: () => void; fail: (error: unknown) => void };
  }
}

/**
 * Lifts the startup splash after the first render on every platform, and tells the startup guard
 * once the workspace reached a screen the user can act on (app or safe mode).
 */
export function BootSignal() {
  const status = useWorkspaceStore((s) => s.status);

  useEffect(() => {
    document.documentElement.classList.remove('desktop-booting');
  }, []);

  useEffect(() => {
    if (status === 'ready' || status === 'safe' || status === 'error') window.__daftarBoot?.ready();
  }, [status]);

  return null;
}
