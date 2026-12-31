import { useSyncExternalStore } from 'react';

export const TOUCH_QUERY = '(pointer: coarse)';

function media(): MediaQueryList | null {
  return typeof window === 'undefined' || !window.matchMedia ? null : window.matchMedia(TOUCH_QUERY);
}

export function isTouch(): boolean {
  return media()?.matches ?? false;
}

function subscribe(onChange: () => void): () => void {
  const list = media();
  list?.addEventListener?.('change', onChange);
  return () => list?.removeEventListener?.('change', onChange);
}

/** True when the primary pointer is a finger. */
export function useTouch(): boolean {
  return useSyncExternalStore(subscribe, isTouch, () => false);
}
