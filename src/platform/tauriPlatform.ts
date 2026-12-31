import type { PlatformService, RuntimeInfo } from './types';
import { webPlatform } from './webPlatform';

/** Native bindings are loaded only after runtime detection; web bundles use the no-op adapter. */
export const tauriPlatform: PlatformService = {
  isDesktop: true,
  // WebView2 handles anchor downloads itself. Android (stage 4) needs a native implementation here.
  saveFile: webPlatform.saveFile,
  // `window.open` does nothing inside the Tauri webview.
  canOpenDocuments: false,
  openDocument: async () => undefined,
  async runtimeInfo() {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<RuntimeInfo>('get_runtime_info');
  },
  async showMainWindow() {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().show();
  },
  async minimizeWindow() {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  },
  async toggleMaximizeWindow() {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const current = getCurrentWindow();
    if (await current.isMaximized()) await current.unmaximize();
    else await current.maximize();
  },
  async closeWindow() {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  },
  async openDataFolder() {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('open_data_directory');
  },
};
