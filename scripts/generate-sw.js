import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const distDirectory = path.resolve('dist');

async function getFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const filePath = path.join(directory, entry.name);
    return entry.isDirectory() ? getFiles(filePath) : [filePath];
  }));
  return nested.flat();
}

const files = (await getFiles(distDirectory))
  .filter((filePath) => path.basename(filePath) !== 'sw.js')
  .sort();
const shellFiles = files.filter((filePath) => {
  const relativePath = path.relative(distDirectory, filePath).split(path.sep).join('/');
  return relativePath === 'index.html'
    || relativePath === 'manifest.webmanifest'
    || /^assets\/(?:index|react-vendor|firebase|supabase|icons)-[^/]+\.(?:js|css)$/.test(relativePath);
});
const hash = createHash('sha256');

for (const filePath of shellFiles) {
  hash.update(path.relative(distDirectory, filePath));
  hash.update(await readFile(filePath));
}

const cacheVersion = hash.digest('hex').slice(0, 12);
const precacheUrls = shellFiles.map((filePath) => `/${path.relative(distDirectory, filePath).split(path.sep).join('/')}`);

const serviceWorker = `
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyAEC-Pd7tfSx8qZOaoGEtDuuomalEXf064',
  authDomain: 'swint-2027.firebaseapp.com',
  projectId: 'swint-2027',
  messagingSenderId: '84650328144',
  appId: '1:84650328144:web:6bbc58f38e896266841155'
});

const firebaseMessaging = firebase.messaging();
const SITE_MANIFEST_URL = 'https://nuukknqtpugtknqyygbp.supabase.co/functions/v1/site-manifest';

async function getNotificationIcon() {
  try {
    const response = await fetch(SITE_MANIFEST_URL, { cache: 'no-store' });
    if (!response.ok) throw new Error('Manifest request failed with status ' + response.status + '.');
    const manifest = await response.json();
    return manifest.icons?.find((icon) => icon.sizes === '192x192')?.src || '/favicon-192.png';
  } catch (error) {
    console.error('Could not load the current Swint notification icon:', error);
    return '/favicon-192.png';
  }
}

firebaseMessaging.onBackgroundMessage(async (payload) => {
  const title = payload.notification?.title || payload.data?.title || 'Swint\\' notification';
  const body = payload.notification?.body || payload.data?.body || '';
  const url = payload.data?.url || '/';
  const icon = await getNotificationIcon();
  return self.registration.showNotification(title, {
    body,
    icon,
    badge: icon,
    data: { url },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
    for (const client of windowClients) {
      if ('focus' in client) {
        client.navigate(url);
        return client.focus();
      }
    }
    return clients.openWindow(url);
  }));
});

const CACHE_NAME = 'swint-shell-${cacheVersion}';
const IMAGE_CACHE_NAME = 'swint-images-v1';
const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('swint-shell-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    const cachedShell = caches.match('/index.html');
    const networkResponse = fetch(request)
      .then(async (response) => {
        if (response.ok && url.origin === self.location.origin) {
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put('/index.html', response.clone());
          } catch (cacheError) {
            console.warn('Could not refresh the cached app shell:', cacheError);
          }
        }
        return response;
      })
      .catch((error) => {
        console.warn('Could not refresh the Swint app shell:', error);
        return cachedShell.then((cached) => cached || new Response('Swint is offline. Reconnect and try again.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        }));
      });
    event.waitUntil(networkResponse.then(() => undefined));
    event.respondWith(cachedShell.then((cached) => {
      if (!cached) return networkResponse;
      const slowNetworkFallback = new Promise((resolve) => setTimeout(() => resolve(cached), 1000));
      return Promise.race([networkResponse, slowNetworkFallback]);
    }));
    return;
  }

  if (request.destination === 'image') {
    const cachePromise = caches.open(IMAGE_CACHE_NAME);
    const cachedImage = cachePromise.then((cache) => cache.match(request));
    const networkResponse = fetch(request);
    const update = Promise.all([cachePromise, networkResponse]).then(async ([cache, response]) => {
      if (response.ok || response.type === 'opaque') {
        try {
          await cache.put(request, response.clone());
          const keys = await cache.keys();
          while (keys.length > 150) {
            await cache.delete(keys.shift());
          }
        } catch (cacheError) {
          console.warn('Could not cache this image for offline use:', cacheError);
        }
      }
      return response;
    });
    event.waitUntil(update.then(() => undefined).catch((error) => {
      console.warn('Could not refresh this image cache:', error);
    }));
    event.respondWith(cachedImage.then((cached) => cached || networkResponse));
    return;
  }

  if (url.origin === self.location.origin
      && (PRECACHE_URLS.includes(url.pathname) || url.pathname.startsWith('/assets/'))) {
    const cachePromise = caches.open(CACHE_NAME);
    const cachedAsset = cachePromise.then((cache) => cache.match(request));
    const networkResponse = fetch(request);
    const update = Promise.all([cachePromise, networkResponse]).then(async ([cache, response]) => {
      if (response.ok) await cache.put(request, response.clone());
      return response;
    });
    event.waitUntil(update.then(() => undefined).catch((error) => {
      console.warn('Could not cache this app asset:', error);
    }));
    event.respondWith(cachedAsset.then((cached) => cached || networkResponse));
  }
});
`;

await writeFile(path.join(distDirectory, 'sw.js'), serviceWorker.trimStart());
console.log(`Generated offline worker with ${precacheUrls.length} precached files.`);
