const LOCAL_MEDIA_CACHE_NAME = 'glowup-local-media-v1';
const REMOTE_MEDIA_CACHE_NAME = 'glowup-remote-images-v1';

// Core local assets used in Mattina, Postura, and Lookmaxing guides
export const CORE_LOCAL_OFFLINE_ASSETS: string[] = [
  '/assets/aistudio/mattina_1.jpg',
  '/assets/aistudio/mattina_2.jpg',
  '/assets/aistudio/mattina_3.jpg',
  '/assets/aistudio/postura_ex7.jpg',
  '/assets/aistudio/postura_ex8.jpg',
  '/assets/aistudio/IMG_1475_24ce9047.jpeg',
  '/assets/aistudio/IMG_1476_04e0ed3b.jpeg',
  '/assets/aistudio/IMG_1477_95f1e0ec.jpeg',
  '/assets/aistudio/IMG_1478_77e46c09.jpeg',
  '/assets/aistudio/IMG_1480_c0d8f909.jpeg',
  '/assets/aistudio/IMG_1482_2f5c9f09.jpeg',
  '/assets/aistudio/IMG_1483_0dfdd5d9.jpeg',
  '/assets/aistudio/IMG_1484_898ba3db.jpeg',
  '/assets/aistudio/IMG_1485_c016382d.jpeg',
  '/assets/aistudio/IMG_1486_c7b47c7f.jpeg',
  '/assets/aistudio/IMG_1487_61a7a36d.jpeg',
  '/assets/aistudio/IMG_1488_c93f38bd.jpeg',
  '/assets/aistudio/IMG_1489_1ce6a31f.jpeg',
  '/assets/aistudio/IMG_2041_869bd536.jpeg',
  '/assets/aistudio/IMG_3743_c553e83a.jpeg',
  '/uploads/isometrie_collo_4_direzioni.jpg',
  '/uploads/sonno_postura_1.jpg',
  '/uploads/sonno_postura_2.jpg'
];

export async function requestPersistentStorageSafe(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    const alreadyPersisted = await navigator.storage.persisted?.();
    if (alreadyPersisted) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function warmOfflineAssets(
  urls: string[] = CORE_LOCAL_OFFLINE_ASSETS,
  onProgress?: (done: number, total: number) => void
): Promise<{ cached: number; total: number }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { cached: 0, total: urls.length };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { cached: 0, total: urls.length };
  }

  let cached = 0;
  const total = urls.length;

  const localCache = await caches.open(LOCAL_MEDIA_CACHE_NAME);
  const remoteCache = await caches.open(REMOTE_MEDIA_CACHE_NAME);

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    try {
      const isSameOrigin = url.startsWith('/') || url.startsWith(window.location.origin);
      const targetCache = isSameOrigin ? localCache : remoteCache;
      const existing = await targetCache.match(url);
      if (existing) {
        cached += 1;
      } else {
        const res = await fetch(url, { mode: isSameOrigin ? 'same-origin' : 'no-cors' });
        if (res && (res.ok || res.type === 'opaque')) {
          await targetCache.put(url, res);
          cached += 1;
        }
      }
    } catch {
      // Skip unreachable images gracefully without blocking other assets
    }
    onProgress?.(i + 1, total);
  }

  return { cached, total };
}

export async function getOfflineCacheSummary(): Promise<{
  swActive: boolean;
  cachedLocalCount: number;
  cachedRemoteCount: number;
}> {
  if (typeof window === 'undefined') {
    return { swActive: false, cachedLocalCount: 0, cachedRemoteCount: 0 };
  }
  const swActive = Boolean(navigator.serviceWorker?.controller);
  if (!('caches' in window)) {
    return { swActive, cachedLocalCount: 0, cachedRemoteCount: 0 };
  }
  try {
    const localCache = await caches.open(LOCAL_MEDIA_CACHE_NAME);
    const remoteCache = await caches.open(REMOTE_MEDIA_CACHE_NAME);
    const [localKeys, remoteKeys] = await Promise.all([localCache.keys(), remoteCache.keys()]);
    return {
      swActive,
      cachedLocalCount: localKeys.length,
      cachedRemoteCount: remoteKeys.length
    };
  } catch {
    return { swActive, cachedLocalCount: 0, cachedRemoteCount: 0 };
  }
}
