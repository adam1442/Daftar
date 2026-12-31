import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assetRepo } from '@/core/repo/assetRepo';
import { sanitizePastedHtml } from '@/features/io/sanitizeHtml';
import { platform } from '@/platform';
import { useSettingsStore } from '@/store/settingsStore';
import { useUiStore } from '@/store/uiStore';
import { AttachBar } from './components/AttachBar';
import { buildExtensions } from './extensions';
import { insertFiles } from './insertFiles';

const noop = () => {};
const hooks = { openBlockMenu: noop, focusToolbar: noop, openLink: noop, openShortcuts: noop };
let editor: Editor;

function Harness() {
  const instance = useEditor({ extensions: buildExtensions({ getPageId: () => 'p1', hooks }) });
  if (!instance) return null;
  editor = instance;
  return (
    <>
      <EditorContent editor={instance} />
      <AttachBar editor={instance} pageId="p1" />
    </>
  );
}

async function mount(): Promise<void> {
  render(<Harness />);
  await waitFor(() => expect(editor?.isDestroyed).toBe(false));
}

const types = (): string[] => (editor.getJSON().content ?? []).map((n) => n.type ?? '');
const file = (name: string, type: string, body = 'x') => new File([body], name, { type });

beforeEach(() => {
  useSettingsStore.setState({ language: 'en', digits: 'latin' });
  useUiStore.setState({ toasts: [] });
  vi.restoreAllMocks();
});

describe('file attachments in the editor', () => {
  it('makes safe images image blocks and everything else (SVG, HTML) cards', async () => {
    await mount();
    await insertFiles(
      editor,
      [file('a.png', 'image/png'), file('b.svg', 'image/svg+xml'), file('c.html', 'text/html')],
      'p1',
      'end',
    );
    expect(types().slice(0, 3)).toEqual(['image', 'fileAttachment', 'fileAttachment']);
    expect(await screen.findByRole('group', { name: 'Attachment: c.html' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(document.querySelector('iframe, object, embed')).toBeNull();
  });

  it('keeps a card intact through copy and sanitized paste', async () => {
    await mount();
    await insertFiles(editor, [file('a.zip', 'application/zip')], 'p1');
    const before = editor.getJSON().content?.[0];
    const html = sanitizePastedHtml(editor.getHTML());
    editor.commands.setContent(html);
    expect(editor.getJSON().content?.[0]).toEqual(before);
  });

  it('saves through the platform and can be removed', async () => {
    const save = vi.spyOn(platform, 'saveFile').mockResolvedValue();
    await mount();
    await insertFiles(editor, [file('notes.zip', 'application/zip', 'zipzip')], 'p1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Save file' }));
    expect(save).toHaveBeenCalledWith('notes.zip', expect.anything());
    expect(screen.getByText('6 B')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove attachment' }));
    expect(types()).not.toContain('fileAttachment');
  });

  it('previews audio only on request', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await mount();
    await insertFiles(editor, [file('s.mp3', 'audio/mpeg')], 'p1');
    const button = await screen.findByRole('button', { name: 'Preview' });
    expect(document.querySelector('audio')).toBeNull();
    await userEvent.setup().click(button);
    expect(document.querySelector('audio')).toHaveAttribute('src', 'blob:x');
  });

  it('rejects oversized files with a clear message', async () => {
    const put = vi.spyOn(assetRepo, 'put');
    await mount();
    const big = file('big.bin', '');
    Object.defineProperty(big, 'size', { value: 25 * 1024 * 1024 + 1 });
    await insertFiles(editor, [big], 'p1');
    expect(put).not.toHaveBeenCalled();
    expect(useUiStore.getState().toasts[0]).toMatchObject({
      key: 'ed.file.tooLarge',
      params: { name: 'big.bin' },
    });
  });

  it('reports a full disk', async () => {
    vi.spyOn(assetRepo, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'));
    await mount();
    await insertFiles(editor, [file('a.txt', 'text/plain')], 'p1');
    expect(useUiStore.getState().toasts[0]?.key).toBe('ed.file.noSpace');
    expect(types()).not.toContain('fileAttachment');
  });

  it('attaches from the visible button through a standard file input', async () => {
    await mount();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Attach file' }));
    const input = document.querySelector<HTMLInputElement>('input[data-daftar-picker]');
    if (!input) throw new Error('no picker');
    Object.defineProperty(input, 'files', { value: [file('d.pdf', 'application/pdf')] });
    fireEvent.change(input);
    expect(await screen.findByRole('button', { name: 'Open' })).toBeInTheDocument();
  });
});
