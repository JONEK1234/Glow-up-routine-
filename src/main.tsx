import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import {requestPersistentStorageSafe, warmOfflineAssets} from './utils/offlineCache';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

const runIdleOfflineSetup = () => {
  void requestPersistentStorageSafe();
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    const scheduleWarm = () => {
      void warmOfflineAssets();
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(scheduleWarm, { timeout: 4000 });
    } else {
      globalThis.setTimeout(scheduleWarm, 2500);
    }
  }
};

// Register Workbox PWA Service Worker in production (in dev, vite-plugin-pwa handles registration)
if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisteredSW() {
        runIdleOfflineSetup();
      },
      onRegisterError() {
        // Ignore registration error inside restricted iframe environments
      }
    });
  } catch {
    runIdleOfflineSetup();
  }
} else if (typeof window !== 'undefined') {
  runIdleOfflineSetup();
}
