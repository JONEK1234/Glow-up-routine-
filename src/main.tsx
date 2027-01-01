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

// Register Workbox PWA Service Worker for full offline shell + runtime caching
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisteredSW() {
        // Request persistent storage & warm core local images silently when idle & online
        void requestPersistentStorageSafe();
        if (navigator.onLine) {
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
      },
      onRegisterError() {
        // Ignore registration error inside restricted iframe environments
      }
    });
  } catch {
    // Graceful fallback if service worker registration is blocked
  }
} else {
  void requestPersistentStorageSafe();
}
