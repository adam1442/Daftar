/** Pure rules for attachments of any type (docs/FEATURES_CONTRACT.md). */

export const MAX_ASSET_BYTES = 25 * 1024 * 1024;

export const FALLBACK_MIME = 'application/octet-stream';

const MIME = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

/** A syntactically valid, lower-case MIME type, or `application/octet-stream`. */
export function safeMime(value: unknown): string {
  if (typeof value !== 'string') return FALLBACK_MIME;
  const type = (value.split(';')[0] ?? '').trim().toLowerCase();
  return type.length <= 127 && MIME.test(type) ? type : FALLBACK_MIME;
}

/** Drops path parts, control characters and bidi overrides (which can disguise an extension). */
export function sanitizeFileName(value: unknown, fallback = 'file'): string {
  if (typeof value !== 'string') return fallback;
  const base = value.split(/[\\/]/).pop() ?? '';
  const clean = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .replace(/^\.+/, '');
  if (clean.length <= 180) return clean || fallback;
  const ext = /\.[^.]{1,12}$/.exec(clean)?.[0] ?? '';
  return clean.slice(0, 180 - ext.length) + ext;
}

const EXT_MIME: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  webm: 'video/webm',
  zip: 'application/zip',
  txt: 'text/plain',
};

export function extensionOf(name: string): string {
  return /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
}

export function mimeFromName(name: string): string {
  return EXT_MIME[extensionOf(name)] ?? FALLBACK_MIME;
}

export type FileKind = 'image' | 'audio' | 'video' | 'pdf' | 'archive' | 'sheet' | 'text' | 'other';

export function fileKind(mime: string, name: string): FileKind {
  const ext = extensionOf(name);
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext)) return 'archive';
  if (['csv', 'xls', 'xlsx', 'ods'].includes(ext)) return 'sheet';
  if (mime.startsWith('text/') || ['md', 'doc', 'docx', 'odt', 'rtf', 'json'].includes(ext)) {
    return 'text';
  }
  return 'other';
}

const PREVIEW: Readonly<Record<string, 'audio' | 'video' | 'pdf'>> = {
  'audio/mpeg': 'audio',
  'audio/mp4': 'audio',
  'audio/aac': 'audio',
  'audio/ogg': 'audio',
  'audio/wav': 'audio',
  'audio/x-wav': 'audio',
  'audio/webm': 'audio',
  'audio/flac': 'audio',
  'video/mp4': 'video',
  'video/webm': 'video',
  'video/ogg': 'video',
  'application/pdf': 'pdf',
};

/** Allow-list: HTML, SVG, XML and everything unknown are never rendered or opened. */
export function previewKind(mime: string): 'audio' | 'video' | 'pdf' | null {
  return PREVIEW[mime] ?? null;
}

/** Types that another app could execute or render as a web page are save/share only. */
export function canOpenExternally(mime: string, name: string): boolean {
  return (
    !/html|svg|xml|javascript|android\.package|x-msdownload/i.test(mime) &&
    !/\.(html?|xhtml|svg|xml|js|mjs|apk|exe|bat|cmd|msi|sh)$/i.test(name)
  );
}
