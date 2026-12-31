import { describe, expect, it } from 'vitest';
import { makePage } from '@/test/factories';
import { collectAssetIds } from '../editor/docQuery';
import { isQuotaError } from '../lib/storageErrors';
import type { Asset } from '../model/types';
import { extractDocText } from '../search/extract';
import { buildDaftarFile, parseDaftarFile, remapBundle } from './bundle';
import { fileKind, previewKind, safeMime, sanitizeFileName } from './fileTypes';
import { planFileImport, type ImportContext } from './importer';
import { exportPagesToFiles } from './mdExport';
import { sanitizeDoc } from './sanitize';

const node = {
  type: 'fileAttachment',
  attrs: { assetId: 'f1', name: 'گزارش (نهایی).pdf', size: 3, mime: 'application/pdf' },
};
const doc = { type: 'doc', content: [node] };
const asset: Asset = {
  id: 'f1',
  pageId: 'p1',
  name: 'گزارش (نهایی).pdf',
  type: 'application/pdf',
  size: 3,
  blob: new Blob(['abc'], { type: 'application/pdf' }),
  createdAt: 1,
};
const context = (): ImportContext => {
  let n = 0;
  return {
    now: 1,
    makeId: () => `n${(n += 1)}`,
    rootAfter: null,
    names: { imported: 'i', untitled: 'u', defaultView: 'v' },
    stripHtml: (s) => s,
  };
};

describe('attachment rules', () => {
  it('never previews active content and cleans names and types', () => {
    for (const type of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml']) {
      expect(previewKind(type)).toBeNull();
    }
    expect(previewKind('audio/mpeg')).toBe('audio');
    expect(safeMime('Text/HTML; charset=utf-8')).toBe('text/html');
    expect(safeMime('"><script>')).toBe('application/octet-stream');
    expect(sanitizeFileName('../../a\u202Efdp.exe')).toBe('afdp.exe');
    expect(sanitizeFileName('...')).toBe('file');
    expect(fileKind('', 'x.zip')).toBe('archive');
  });

  it('recognises wrapped quota errors', () => {
    expect(isQuotaError({ name: 'AbortError', inner: { name: 'QuotaExceededError' } })).toBe(true);
    expect(isQuotaError(new Error('no'))).toBe(false);
  });

  it('is referenced, searchable by name and sanitized', () => {
    expect(collectAssetIds(doc)).toEqual(['f1']);
    expect(extractDocText(doc)).toContain('گزارش');
    const forged = { type: 'doc', content: [{ ...node, attrs: { name: '/a/b', mime: 5, x: 1 } }] };
    expect(sanitizeDoc(forged).doc).toMatchObject({
      content: [{ attrs: { name: 'b', mime: 'application/octet-stream', size: 0 } }],
    });
  });

  it('round-trips any type through .daftar.json, also as a copy', async () => {
    const html = { ...asset, type: 'text/html', blob: new Blob(['abc']) };
    const file = await buildDaftarFile({
      pages: [makePage({ id: 'p1', content: doc })],
      databases: [],
      assets: [html],
      now: 1,
      appVersion: '1',
    });
    const parsed = parseDaftarFile(JSON.stringify(file));
    if (!parsed.ok) throw new Error('rejected');
    expect(parsed.bundle.assets[0]?.type).toBe('text/html');
    let n = 0;
    const copy = remapBundle(parsed.bundle, () => `c${(n += 1)}`);
    expect(collectAssetIds(copy.pages[0]?.content)).toEqual([copy.assets[0]?.id]);
  });

  it('round-trips through the Markdown archive', () => {
    const page = makePage({ id: 'p1', title: 'T', content: doc });
    const files = exportPagesToFiles(['p1'], {
      pages: new Map([['p1', page]]),
      metas: new Map(),
      assets: new Map([['f1', { asset, bytes: new TextEncoder().encode('abc') }]]),
      untitled: 'u',
    });
    const encoder = new TextEncoder();
    const result = planFileImport(
      files.map((f) => ({
        path: f.path,
        data: typeof f.data === 'string' ? encoder.encode(f.data) : f.data,
      })),
      context(),
    );
    expect(result.bundle.assets[0]).toMatchObject({ name: asset.name, type: 'application/pdf' });
    expect(collectAssetIds(result.bundle.pages[0]?.content)).toHaveLength(1);
  });
});
