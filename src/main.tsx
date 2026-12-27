import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import './index.css';

const RELOAD_GUARD_KEY = 'belajarku_last_recovery_reload';

function canAutoReload(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || '0');
    const now = Date.now();
    if (now - last < 15_000) {
      return false;
    }
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

async function clearCachesAndReloadOnce(): Promise<void> {
  if (!canAutoReload()) return;
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // ignore cache cleanup failures
  }
  window.location.reload();
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void clearCachesAndReloadOnce();
  });
}

async function registerServiceWorkerSafely() {
  if (
    !import.meta.env.PROD ||
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator)
  ) {
    return;
  }

  let isInIframe = false;
  try {
    isInIframe = window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  if (isInIframe) {
    return;
  }

  try {
    const swUrl = '/sw.js';
    const probe = await fetch(swUrl, {
      credentials: 'same-origin',
      redirect: 'manual',
      cache: 'no-store',
    });
    if (probe.type === 'opaqueredirect' || probe.redirected || !probe.ok) {
      return;
    }
    const contentType = probe.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('javascript')) {
      return;
    }
    const hadController = Boolean(navigator.serviceWorker.controller);
    if (hadController) {
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded || !canAutoReload()) return;
        reloaded = true;
        window.location.reload();
      });
    }
    const registration = await navigator.serviceWorker.register(swUrl, {
      scope: '/',
      updateViaCache: 'none',
    });
    void registration.update();
  } catch {
    // Ignore SW registration errors in proxied or restricted preview environments
  }
}

void registerServiceWorkerSafely();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
