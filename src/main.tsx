import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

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
        if (reloaded) return;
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

createRoot(document.getElementById('root')!).render(<App />);
