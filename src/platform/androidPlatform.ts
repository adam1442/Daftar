import { setDownloadHandler } from './download';
import { safeFileName } from './kind';
import { nativeUpdates } from './nativeUpdates';
import type { PlatformService, RuntimeInfo } from './types';

/** Window event the UI listens to, so that a failed save is never silent. */
export const SAVE_FAILED_EVENT = 'daftar:save-failed';

const SHARE_DIR = 'shared';

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** System "create document" picker, then write to the returned `content://` URI. */
async function saveFile(name: string, blob: Blob): Promise<void> {
  const { save } = await import('@tauri-apps/plugin-dialog');
  let target: string | null;
  try {
    target = await save({ defaultPath: safeFileName(name) });
  } catch (error) {
    // The Android picker rejects when the user simply backs out of it.
    if (String(error).toLowerCase().includes('cancel')) return;
    throw error;
  }
  if (!target) return;
  const { writeFile } = await import('@tauri-apps/plugin-fs');
  await writeFile(target, await bytesOf(blob));
}

/**
 * Copies the file into the app cache and hands it to another app through the small
 * `SharePlugin` (src-tauri/android): no official Tauri plugin can share or view local files.
 */
async function handOver(mode: 'send' | 'view', name: string, blob: Blob): Promise<void> {
  const { BaseDirectory, mkdir, remove, writeFile } = await import('@tauri-apps/plugin-fs');
  const { invoke } = await import('@tauri-apps/api/core');
  const baseDir = BaseDirectory.AppCache;
  const fileName = safeFileName(name);
  // Keep at most one shared copy on disk.
  await remove(SHARE_DIR, { baseDir, recursive: true }).catch(() => undefined);
  await mkdir(SHARE_DIR, { baseDir, recursive: true });
  await writeFile(`${SHARE_DIR}/${fileName}`, await bytesOf(blob), { baseDir });
  await invoke('share_file', { name: fileName, mime: blob.type || null, mode });
}

/** `target="_blank"` does nothing in the Android WebView: send web links to the browser. */
function routeExternalLinks(): void {
  // Capture phase: some cells stop propagation.
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>('a[href][target="_blank"]');
    // Links inside the editor keep their tap-to-place-caret behaviour.
    if (!link || link.isContentEditable) return;
    if (!/^(https?:|mailto:|tel:)/i.test(link.href)) return;
    event.preventDefault();
    void import('@tauri-apps/plugin-opener').then(({ openUrl }) => openUrl(link.href));
  }, true);
}

export function createAndroidPlatform(): PlatformService {
  setDownloadHandler((name, blob) => {
    void saveFile(name, blob).catch(() => window.dispatchEvent(new Event(SAVE_FAILED_EVENT)));
  });
  routeExternalLinks();
  return {
    kind: 'android',
    isDesktop: false,
    updates: nativeUpdates,
    async runtimeInfo() {
      const { invoke } = await import('@tauri-apps/api/core');
      return invoke<RuntimeInfo>('get_runtime_info');
    },
    showMainWindow: async () => undefined,
    minimizeWindow: async () => undefined,
    toggleMaximizeWindow: async () => undefined,
    closeWindow: async () => undefined,
    openDataFolder: async () => undefined,
    saveFile,
    canShareFiles: true,
    shareFile: (name, blob) => handOver('send', name, blob),
    canOpenFiles: true,
    openFile: (name, blob) => handOver('view', name, blob),
    canOpenDocuments: true,
    openDocument: (blob) =>
      handOver('view', 'document.pdf', new Blob([blob], { type: 'application/pdf' })),
    async onBackButton(handler) {
      const { onBackButtonPress } = await import('@tauri-apps/api/app');
      const listener = await onBackButtonPress(() => handler());
      return () => void listener.unregister();
    },
    async exitApp() {
      const { exit } = await import('@tauri-apps/api/app');
      await exit(0);
    },
  };
}
