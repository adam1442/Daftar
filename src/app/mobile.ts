import { useEffect } from 'react';
import { useMatch, useLocation } from 'react-router-dom';
import { platform } from '@/platform';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { NARROW_QUERY } from './useBoot';

/** Must match `SAVE_FAILED_EVENT` in the Android adapter (not imported: it is Tauri-only code). */
const SAVE_FAILED_EVENT = 'daftar:save-failed';

/** Swipes must start this close to the inline-start edge; wider than Android's own back zone. */
const EDGE_PX = 96;
const MIN_DX = 64;
const MAX_DY = 48;
const MAX_MS = 600;

export interface Swipe {
  startX: number;
  dx: number;
  dy: number;
  ms: number;
  width: number;
  rtl: boolean;
  open: boolean;
}

/** What a finished one-finger swipe should do to the drawer (null: nothing). */
export function swipeAction(s: Swipe): 'open' | 'close' | null {
  if (s.ms > MAX_MS || Math.abs(s.dy) > MAX_DY || Math.abs(s.dx) < MIN_DX) return null;
  const inward = s.rtl ? -s.dx : s.dx;
  const fromEdge = s.rtl ? s.width - s.startX : s.startX;
  if (s.open) return inward < 0 ? 'close' : null;
  return inward > 0 && fromEdge <= EDGE_PX ? 'open' : null;
}

/** Swipes inside something that pans by itself belong to it. */
function ownsHorizontalPan(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el; el = el.parentElement) {
    if (el.matches('input, textarea, select, canvas, [data-no-swipe], [role="dialog"]')) return true;
    if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 4) {
      const overflow = getComputedStyle(el).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
  }
  return false;
}

const OVERLAYS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

export interface BackActions {
  /** Navigates to the previous screen. */
  back: () => void;
  exit: () => void;
  historyDepth: number;
  narrow: boolean;
}

/** Android back: close what is on top, then the drawer, then go back, then leave. */
export function handleBack({ back, exit, historyDepth, narrow }: BackActions): void {
  const overlays = document.querySelectorAll<HTMLElement>(OVERLAYS);
  const top = overlays[overlays.length - 1];
  if (top) {
    // Every overlay already closes on Escape; reuse that instead of tracking them here.
    const focused = document.activeElement;
    const target = focused && focused !== document.body ? focused : top;
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }),
    );
    return;
  }
  const ui = useUiStore.getState();
  if (ui.graphOpen) ui.setGraphOpen(false);
  else if (narrow && ui.sidebarOpen) ui.setSidebarOpen(false);
  else if (ui.focusMode) ui.setFocusMode(false);
  else if (historyDepth > 0) back();
  else exit();
}

const narrow = (): boolean => window.matchMedia?.(NARROW_QUERY).matches ?? false;

/** Drawer gestures, keyboard inset and the Android back button. Mounted once by the shell. */
export function useMobileBehaviors(): void {
  const { pathname } = useLocation();
  const pageId = useMatch('/p/:id')?.params['id'];

  // Picking a page in the drawer should reveal it.
  useEffect(() => {
    const ui = useUiStore.getState();
    // The welcome tour points at the drawer, so it stays open while the tour runs.
    if (narrow() && ui.sidebarOpen && !ui.tourOpen) ui.setSidebarOpen(false);
  }, [pathname, pageId]);

  useEffect(() => {
    let start: { x: number; y: number; t: number } | null = null;
    const onStart = (event: TouchEvent): void => {
      const touch = event.touches[0];
      const busy = !window.getSelection()?.isCollapsed || ownsHorizontalPan(event.target);
      start =
        touch && event.touches.length === 1 && narrow() && !busy
          ? { x: touch.clientX, y: touch.clientY, t: event.timeStamp }
          : null;
    };
    const onEnd = (event: TouchEvent): void => {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const ui = useUiStore.getState();
      const action = swipeAction({
        startX: start.x,
        dx: touch.clientX - start.x,
        dy: touch.clientY - start.y,
        ms: event.timeStamp - start.t,
        width: window.innerWidth,
        rtl: document.documentElement.dir === 'rtl',
        open: ui.sidebarOpen,
      });
      start = null;
      if (action) ui.setSidebarOpen(action === 'open');
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
    };
  }, []);

  // The part of the layout viewport covered by the on-screen keyboard (0 when the window resizes).
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const measure = (): void => {
      // Pinch zoom also shrinks the visual viewport; only an unzoomed one means "keyboard".
      const inset =
        viewport.scale > 1.05
          ? 0
          : Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty('--kb-inset', `${Math.round(inset)}px`);
    };
    // Only a size change (keyboard shown/hidden) may move the page; panning must not.
    const update = (): void => {
      measure();
      // Keep the caret above the keyboard and the editor toolbar.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.isContentEditable) {
        const selection = window.getSelection();
        const node = selection?.anchorNode;
        const element = node instanceof Element ? node : node?.parentElement;
        element?.scrollIntoView?.({ block: 'nearest' });
      }
    };
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', measure);
    };
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    void platform
      .onBackButton(() => {
        const state = window.history.state as { idx?: number } | null;
        handleBack({
          historyDepth: state?.idx ?? 0,
          narrow: narrow(),
          back: () => window.history.back(),
          exit: () =>
            void useWorkspaceStore
              .getState()
              .settled()
              .finally(() => platform.exitApp()),
        });
      })
      .then((unsubscribe) => {
        if (cancelled) unsubscribe();
        else stop = unsubscribe;
      })
      .catch(() => undefined);
    const onSaveFailed = (): void =>
      useUiStore.getState().pushToast({ key: 'data.exportFailed', tone: 'danger' });
    window.addEventListener(SAVE_FAILED_EVENT, onSaveFailed);
    return () => {
      cancelled = true;
      stop?.();
      window.removeEventListener(SAVE_FAILED_EVENT, onSaveFailed);
    };
  }, []);
}
