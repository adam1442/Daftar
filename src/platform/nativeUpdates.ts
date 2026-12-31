import type { ApplyOutcome, UpdateInstaller } from './types';

/** Shared by the desktop and Android adapters; imported only by them, so the web build omits it. */
export const nativeUpdates: UpdateInstaller = {
  async download(version, onProgress) {
    const { invoke, Channel } = await import('@tauri-apps/api/core');
    const progress = new Channel<{ received: number; total: number }>();
    progress.onmessage = (message) => onProgress(message.received, message.total);
    await invoke('update_download', { version, onProgress: progress });
  },
  async apply() {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<ApplyOutcome>('update_apply');
  },
  async openInBrowser(url) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  },
};
