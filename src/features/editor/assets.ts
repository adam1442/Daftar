import { newId } from '@/core/model/ids';
import type { ID } from '@/core/model/types';
import { assetRepo } from '@/core/repo/assetRepo';
import { bytesToBase64 } from '@/core/io/base64';
import {
  FALLBACK_MIME,
  MAX_ASSET_BYTES,
  mimeFromName,
  safeMime,
  sanitizeFileName,
} from '@/core/io/fileTypes';
import { ALLOWED_IMAGE_TYPES } from '@/core/io/imageTypes';

/**
 * Object-URL cache for stored images. A URL is created once per asset per session and kept for
 * the page lifetime (revoking while an <img> may still be re-rendered would flash broken
 * images); the browser releases all of them on unload.
 */
const urls = new Map<ID, Promise<string | null>>();

/** URL for showing a stored *image* (image blocks, covers). Other types get null. */
export function getAssetUrl(assetId: ID): Promise<string | null> {
  let hit = urls.get(assetId);
  if (!hit) {
    hit = assetRepo
      .get(assetId)
      .then((asset) => (asset ? imageUrl(asset.blob, asset.type) : null))
      .catch(() => null);
    urls.set(assetId, hit);
  }
  return hit;
}

async function imageUrl(blob: Blob, type: string): Promise<string | null> {
  if (!type.startsWith('image/')) return null;
  // A blob: URL of an SVG opened in its own tab would run its script with our origin; data: cannot.
  if (type === 'image/svg+xml') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return `data:image/svg+xml;base64,${bytesToBase64(bytes)}`;
  }
  return URL.createObjectURL(blob);
}

export function fileType(file: File): string {
  const declared = safeMime(file.type);
  return declared === FALLBACK_MIME ? mimeFromName(file.name) : declared;
}

/** Only these types become image blocks; SVG and exotic formats are plain attachments. */
export function isImageFile(file: File): boolean {
  return ALLOWED_IMAGE_TYPES.has(fileType(file));
}

/** Stores the file and returns the new asset id. Throws `RangeError` when over the size limit. */
export async function storeFile(file: File, pageId: ID): Promise<ID> {
  if (file.size > MAX_ASSET_BYTES) throw new RangeError('file too large');
  const id = newId();
  const type = fileType(file);
  await assetRepo.put({
    id,
    pageId,
    name: sanitizeFileName(file.name),
    type,
    size: file.size,
    blob: file.type === type ? file : new Blob([file], { type }),
    createdAt: Date.now(),
  });
  return id;
}

/** Used by the cover picker. */
export const storeImage = storeFile;

/** Images inserted in this session that still need their (required) alt text: focus the field. */
export const freshImages = new Set<string>();
