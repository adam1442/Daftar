import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { MAX_ASSET_BYTES, sanitizeFileName } from '@/core/io/fileTypes';
import { isQuotaError } from '@/core/lib/storageErrors';
import type { MessageKey } from '@/i18n';
import { useUiStore } from '@/store/uiStore';
import { fileType, freshImages, isImageFile, storeFile } from './assets';

export interface PickOptions {
  accept?: string;
  /** Ask a phone for the camera directly. */
  capture?: 'environment';
}

/** Opens the standard file picker (gallery / camera / files on mobile). */
export function pickFiles(options: PickOptions, onPick: (files: File[]) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  if (options.accept) input.accept = options.accept;
  if (options.capture) input.setAttribute('capture', options.capture);
  else input.multiple = true;
  // Attached to the document: some mobile browsers drop `change` on a detached input.
  input.hidden = true;
  input.dataset['daftarPicker'] = 'true';
  input.addEventListener('change', () => {
    onPick([...(input.files ?? [])]);
    input.remove();
  });
  input.addEventListener('cancel', () => input.remove());
  document.body.append(input);
  input.click();
}

function report(key: MessageKey, name: string): void {
  useUiStore.getState().pushToast({ key, params: { name }, tone: 'danger' });
}

/**
 * Stores files as assets and inserts one block per file (image or attachment card) in a single
 * undo step. `position` is a document position (drop), `'end'` appends, omitted uses the cursor.
 */
export async function insertFiles(
  editor: Editor,
  files: readonly File[],
  pageId: string,
  position?: number | 'end',
): Promise<void> {
  const blocks: Record<string, unknown>[] = [];
  for (const file of files) {
    const name = sanitizeFileName(file.name);
    if (file.size > MAX_ASSET_BYTES) {
      report('ed.file.tooLarge', name);
      continue;
    }
    try {
      const assetId = await storeFile(file, pageId);
      if (isImageFile(file)) {
        freshImages.add(assetId);
        blocks.push({ type: 'image', attrs: { assetId, alt: null } });
      } else {
        blocks.push({
          type: 'fileAttachment',
          attrs: { assetId, name, size: file.size, mime: fileType(file) },
        });
      }
    } catch (error) {
      if (isQuotaError(error)) {
        report('ed.file.noSpace', name);
        break;
      }
      report('toast.persistFailed', name);
    }
  }
  if (blocks.length === 0 || editor.isDestroyed) return;

  const { doc, selection } = editor.state;
  const chain = editor.chain().focus();
  if (position === 'end') {
    const last = doc.lastChild;
    const emptyTail = last?.type.name === 'paragraph' && last.content.size === 0;
    const end = doc.content.size;
    chain.insertContentAt(emptyTail ? { from: end - last.nodeSize, to: end } : end, blocks);
  } else if (position !== undefined) {
    // The document may have changed while the files were being stored.
    chain.insertContentAt(Math.min(position, doc.content.size), blocks);
  } else if (selection instanceof NodeSelection) {
    // Never replace a selected image or card with the new one.
    chain.insertContentAt(selection.to, blocks);
  } else {
    chain.insertContent(blocks);
  }
  chain.run();
}
