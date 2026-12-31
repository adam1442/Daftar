import type { PlatformKind } from './types';

/** The Android system WebView always says so in its user agent; no native call is needed. */
export function detectTauriKind(userAgent: string): Exclude<PlatformKind, 'web'> {
  return /android/i.test(userAgent) ? 'android' : 'windows';
}

/** A file name safe to create inside the app cache (no separators, no hidden files). */
export function safeFileName(name: string): string {
  const cleaned = Array.from(name, (ch) => (ch < ' ' || '/\\:*?"<>|'.includes(ch) ? '_' : ch))
    .join('')
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return 'file';
  if (cleaned.length <= 100) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  const extension = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, 100 - extension.length) + extension;
}
