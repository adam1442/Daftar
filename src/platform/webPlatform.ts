import { downloadBlob } from './download';
import type { PlatformService } from './types';

export const webPlatform: PlatformService = {
  isDesktop: false,
  runtimeInfo: async () => null,
  showMainWindow: async () => undefined,
  minimizeWindow: async () => undefined,
  toggleMaximizeWindow: async () => undefined,
  closeWindow: async () => undefined,
  openDataFolder: async () => undefined,
  saveFile: async (name, blob) => {
    downloadBlob(name, new Blob([blob], { type: 'application/octet-stream' }));
  },
  canOpenDocuments: true,
  openDocument: async (blob) => {
    // Forced type: the browser uses its PDF viewer and never sniffs the bytes into HTML.
    const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  },
};
