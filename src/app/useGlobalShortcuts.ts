import { useEffect } from 'react';
import { useUiStore } from '@/store/uiStore';

/** App-wide shortcuts; tab, capture and writing shortcuts live in TabsController. */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      const ui = useUiStore.getState();
      const { code, shiftKey } = event;
      if (code === 'KeyK' && !shiftKey) ui.setSearchOpen(!ui.searchOpen);
      else if (code === 'Backslash' && !shiftKey) ui.toggleSidebar();
      else if (code === 'Slash' && !shiftKey) ui.setShortcutsOpen(!ui.shortcutsOpen);
      else if (code === 'KeyF' && shiftKey) ui.setFocusMode(!ui.focusMode);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
