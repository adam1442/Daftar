import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from '@/app/App';
import { initGlass } from '@/ui/glass';
import { platform } from '@/platform';
import '@/styles/tokens.css';
import '@/styles/themes.css';
import '@/styles/accents.css';
import '@/styles/base.css';
import '@/styles/typography.css';
import '@/styles/covers.css';
import '@/styles/page-options.css';
import '@/styles/glass.tokens.css';
import '@/styles/motion.generated.css';
import '@/styles/motion.css';
import '@/styles/glass.css';
import '@/styles/print.css';
import './styles/mobile.css';

// Resolve the glass tier before first render so the first frame already has the right material.
initGlass();

// A file dropped outside the editor must not navigate the window away (an HTML file would run).
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, (event) => {
    if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (type === 'dragover') event.dataTransfer.dropEffect = 'none';
  });
}

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

createRoot(container, {
  // A render crash during startup would otherwise leave only the splash or a blank screen.
  onUncaughtError: (error) => {
    console.error(error);
    window.__daftarBoot?.fail(error);
  },
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Desktop uses its own immutable bundle; only the browser/PWA build registers a service worker.
if (platform.kind === 'web') registerSW({ immediate: true });

// IndexedDB is still the source of truth; request browser-level persistence as an extra safeguard.
if (platform.kind !== 'web' && navigator.storage?.persist) {
  void navigator.storage
    .persist()
    .then((granted) => {
      try {
        localStorage.setItem('daftar.desktop.persist', granted ? 'granted' : 'denied');
      } catch {
        // Settings can still show the platform-independent storage guidance.
      }
    })
    .catch(() => {
      try {
        localStorage.setItem('daftar.desktop.persist', 'denied');
      } catch {
        // Storage diagnostics are best-effort and never block startup.
      }
    });
}
