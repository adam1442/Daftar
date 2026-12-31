import { detectTauriKind } from './kind';
import type { PlatformService } from './types';
import { webPlatform } from './webPlatform';

declare const __DAFTAR_TAURI__: boolean;

const isTauriRuntime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// The compile-time flag lets the ordinary PWA build eliminate every native import.
export const platform: PlatformService =
  typeof __DAFTAR_TAURI__ !== 'undefined' && __DAFTAR_TAURI__ && isTauriRuntime
    ? detectTauriKind(navigator.userAgent) === 'android'
      ? (await import('./androidPlatform')).createAndroidPlatform()
      : (await import('./tauriPlatform')).tauriPlatform
    : webPlatform;
