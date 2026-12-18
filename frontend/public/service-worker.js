const CACHE_NAME = 'goldledger-shell-v1';
const APP_SHELL = ['/', '/index.html'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch('/index.html')
      .then((response) => {
        if (!response.ok) throw new Error('Could not load the app shell.');
        return response.text();
      })
      .then(async (html) => {
        const assetUrls = Array.from(html.matchAll(/(?:src|href)=["']([^"']+)["']/g))
          .map((match) => new URL(match[1], self.location.origin))
          .filter((url) =>
            url.origin === self.location.origin && /\.(js|css)$/.test(url.pathname)
          )
          .map((url) => url.href);
        const cache = await caches.open(CACHE_NAME);
        await cache.addAll([...new Set([...APP_SHELL, ...assetUrls])]);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('goldledger-shell-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE_NAME)
              .then((cache) => cache.put('/index.html', copy))
              .catch((error) => console.error('Could not cache the app page.', error));
          }
          return response;
        })
        .catch(async () => {
          const cachedPage = await caches.match('/index.html');
          if (cachedPage) return cachedPage;
          throw new Error('The app shell is not available offline yet.');
        })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME)
            .then((cache) => cache.put(request, copy))
            .catch((error) => console.error('Could not cache an app resource.', error));
        }
        return response;
      });
    })
  );
});
