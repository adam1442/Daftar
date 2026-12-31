import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { ShortcutsDialog } from '@/features/editor/ShortcutsDialog';
import { PaletteHost } from '@/features/command/PaletteHost';
import { Tour } from '@/features/onboarding/Tour';
import { HomeRoute, NotFound, PageView } from '@/features/page/PageView';
import { SettingsDialog } from '@/features/settings/SettingsDialog';
import { Sidebar } from '@/features/sidebar/Sidebar';
import { DesktopTitlebar } from '@/features/system/DesktopTitlebar';
import { ErrorBoundary } from '@/features/system/ErrorBoundary';
import { SafeMode } from '@/features/system/SafeMode';
import { PaneLayout } from '@/features/tabs/PaneLayout';
import { QuickSwitcher } from '@/features/tabs/QuickSwitcher';
import { TabsController } from '@/features/tabs/TabsController';
import { useT } from '@/i18n/useT';
import { useFeature } from '@/store/featuresStore';
import { useRecentStore } from '@/store/recentStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkflowStore } from '@/store/workflowStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Button } from '@/ui/Button';
import { Skeleton } from '@/ui/Skeleton';
import { AmbientBackdrop } from '@/ui/ambient/AmbientBackdrop';
import { NARROW_QUERY, useBoot } from './useBoot';
import { useGlobalShortcuts } from './useGlobalShortcuts';
import styles from './AppShell.module.css';

const AgendaPage = lazy(() => import('@/features/agenda/AgendaPage'));
const GraphPanel = lazy(() => import('@/features/graph/GraphPanel'));
const QuickCaptureDialog = lazy(() => import('@/features/capture/QuickCaptureDialog'));
const DesignGallery =
  import.meta.env.DEV || import.meta.env.MODE === 'gallery'
    ? lazy(() => import('@/features/gallery/DesignGallery'))
    : null;

export function AppShell() {
  const t = useT();
  const location = useLocation();
  const status = useWorkspaceStore((s) => s.status);
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const sidebarWidth = useUiStore((s) => s.sidebarWidth);
  const focusMode = useUiStore((s) => s.focusMode);
  const graphOpen = useUiStore((s) => s.graphOpen);
  const tourOpen = useUiStore((s) => s.tourOpen);
  const announcement = useUiStore((s) => s.announcement);
  const captureOpen = useWorkflowStore((s) => s.captureOpen);
  const tabsOn = useFeature('tabs');
  const mainRef = useRef<HTMLElement>(null);
  const [captureSeen, setCaptureSeen] = useState(false);
  useBoot();
  useGlobalShortcuts();

  useEffect(() => {
    if (captureOpen) setCaptureSeen(true);
  }, [captureOpen]);

  useEffect(() => {
    const id = /^\/p\/([^/]+)/.exec(location.pathname)?.[1];
    if (id && status === 'ready') useRecentStore.getState().visit(id);
    // The drawer covers the page on phones: close it once a destination is chosen.
    if (window.matchMedia(NARROW_QUERY).matches) useUiStore.getState().setSidebarOpen(false);
  }, [location.pathname, status]);

  if (status === 'safe' || status === 'error') return <SafeMode />;

  const routes = (
    <ErrorBoundary area="page" key={location.pathname}>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<HomeRoute />} />
          <Route path="/p/:id" element={<PageView />} />
          <Route path="/my-day" element={<AgendaPage />} />
          {DesignGallery ? <Route path="/_design" element={<DesignGallery />} /> : null}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );

  return (
    <div className={styles['root']}>
      <AmbientBackdrop />
      <button type="button" className={styles['skip']} onClick={() => mainRef.current?.focus()}>
        {t('app.skipToContent')}
      </button>
      <DesktopTitlebar />
      <div
        className={styles['shell']}
        data-app-shell
        data-focus={focusMode}
        data-sidebar={sidebarOpen}
        style={{ '--sidebar-w': `${sidebarWidth}px` } as CSSProperties}
      >
        <ErrorBoundary area="sidebar">
          <Sidebar />
        </ErrorBoundary>
        {sidebarOpen ? (
          <button
            type="button"
            className={styles['backdrop']}
            aria-label={t('common.close')}
            onClick={() => useUiStore.getState().setSidebarOpen(false)}
          />
        ) : null}
        <main
          ref={mainRef}
          className={styles['main']}
          tabIndex={-1}
          {...(tabsOn ? {} : { 'data-scroll-pane': true })}
        >
          {status === 'ready' ? (
            <PaneLayout>{routes}</PaneLayout>
          ) : (
            <div className={styles['loading']} role="status" aria-label={t('app.loading')}>
              <Skeleton height={32} width="40%" />
              <Skeleton height={18} />
              <Skeleton height={18} width="80%" />
            </div>
          )}
        </main>
      </div>

      {focusMode ? (
        <div className={styles['focusExit']}>
          <Button size="sm" onClick={() => useUiStore.getState().setFocusMode(false)}>
            {t('focus.exit')}
          </Button>
        </div>
      ) : null}

      <div className="sr-only" role="status">
        {announcement.text}
        {/* Alternating invisible suffix re-announces a repeated sentence. */}
        {announcement.n % 2 ? '\u00a0' : ''}
      </div>

      <TabsController />
      <PaletteHost />
      <SettingsDialog />
      <ShortcutsDialog />
      <QuickSwitcher />
      <Suspense fallback={null}>
        {captureSeen ? <QuickCaptureDialog /> : null}
        {graphOpen ? <GraphPanel /> : null}
      </Suspense>
      {tourOpen && status === 'ready' ? <Tour /> : null}
    </div>
  );
}
