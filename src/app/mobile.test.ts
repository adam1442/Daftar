import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canOpenExternally } from '@/core/io/fileTypes';
import { detectTauriKind, safeFileName } from '@/platform/kind';
import { useUiStore } from '@/store/uiStore';
import { handleBack, swipeAction, type Swipe } from './mobile';

const swipe = (patch: Partial<Swipe>): Swipe => ({
  startX: 40,
  dx: 120,
  dy: 5,
  ms: 200,
  width: 400,
  rtl: false,
  open: false,
  ...patch,
});

describe('drawer swipe', () => {
  it('opens from the inline-start edge in both directions', () => {
    expect(swipeAction(swipe({}))).toBe('open');
    expect(swipeAction(swipe({ rtl: true, startX: 360, dx: -120 }))).toBe('open');
  });
  it('ignores the wrong edge, scrolling and slow drags', () => {
    expect(swipeAction(swipe({ rtl: true }))).toBeNull();
    expect(swipeAction(swipe({ startX: 200 }))).toBeNull();
    expect(swipeAction(swipe({ dy: 90 }))).toBeNull();
    expect(swipeAction(swipe({ ms: 900 }))).toBeNull();
  });
  it('closes by swiping back towards the start side', () => {
    expect(swipeAction(swipe({ open: true, dx: -120 }))).toBe('close');
    expect(swipeAction(swipe({ open: true, rtl: true, dx: 120 }))).toBe('close');
  });
});

describe('Android back button', () => {
  const actions = () => ({ back: vi.fn(), exit: vi.fn(), historyDepth: 1, narrow: true });
  beforeEach(() => {
    document.body.innerHTML = '';
    useUiStore.setState({ sidebarOpen: false, graphOpen: false, focusMode: false });
  });

  it('closes an overlay with Escape before anything else', () => {
    document.body.innerHTML = '<div role="dialog"></div>';
    const onKey = vi.fn();
    document.addEventListener('keydown', onKey, { once: true });
    const a = actions();
    handleBack(a);
    expect(onKey).toHaveBeenCalledWith(expect.objectContaining({ key: 'Escape' }));
    expect(a.back).not.toHaveBeenCalled();
  });
  it('then the drawer, then history, then exit', () => {
    useUiStore.setState({ sidebarOpen: true });
    const a = actions();
    handleBack(a);
    expect(useUiStore.getState().sidebarOpen).toBe(false);
    expect(a.back).not.toHaveBeenCalled();
    handleBack(a);
    expect(a.back).toHaveBeenCalledOnce();
    handleBack({ ...a, historyDepth: 0 });
    expect(a.exit).toHaveBeenCalledOnce();
  });
});

describe('platform helpers', () => {
  it('detects Android from the WebView user agent', () => {
    expect(detectTauriKind('Mozilla/5.0 (Linux; Android 14; wv)')).toBe('android');
    expect(detectTauriKind('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows');
  });
  it('makes attachment names safe for the cache folder', () => {
    expect(safeFileName('../../a/b.txt')).toBe('_.._a_b.txt');
    expect(safeFileName('...')).toBe('file');
    expect(safeFileName('گزارش.pdf')).toBe('گزارش.pdf');
    expect(safeFileName(`${'x'.repeat(200)}.pdf`)).toHaveLength(100);
  });
  it('never offers to open web pages or installers in another app', () => {
    expect(canOpenExternally('text/html', 'a.html')).toBe(false);
    expect(canOpenExternally('application/octet-stream', 'a.apk')).toBe(false);
    expect(canOpenExternally('application/msword', 'a.doc')).toBe(true);
  });
});
