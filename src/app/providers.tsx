import { DirectionProvider } from '@radix-ui/react-direction';
import type { ReactNode } from 'react';
import { HashRouter } from 'react-router-dom';
import { useDirection, useT } from '@/i18n/useT';
import { useUiStore } from '@/store/uiStore';
import { Toast, ToastProvider } from '@/ui/Toast';

function Toasts() {
  const t = useT();
  const toasts = useUiStore((s) => s.toasts);
  const dismiss = useUiStore((s) => s.dismissToast);
  return (
    <>
      {toasts.map((item) => (
        <Toast
          key={item.id}
          message={t(item.key, item.params)}
          tone={item.tone}
          dismissLabel={t('toast.dismiss')}
          onClose={() => dismiss(item.id)}
          {...(item.action
            ? { action: { label: t(item.action.labelKey), onRun: item.action.run } }
            : {})}
        />
      ))}
    </>
  );
}

/** HashRouter works from any static path and `file://`; Radix follows the active direction. */
export function Providers({ children }: { children: ReactNode }) {
  const t = useT();
  const dir = useDirection();
  return (
    <DirectionProvider dir={dir}>
      <ToastProvider label={t('toast.region')}>
        <HashRouter>{children}</HashRouter>
        <Toasts />
      </ToastProvider>
    </DirectionProvider>
  );
}
