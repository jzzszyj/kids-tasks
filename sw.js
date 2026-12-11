const CACHE = 'kids-tasks-v10';
const SHELL = [
  './',
  './index.html',
  './edit.html',
  './styles.css',
  './app.js',
  './repo.js',
  './speech.js',
  './edit.js',
  './tasks.json',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function networkFirst(request) {
  return fetch(request)
    .then((response) => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })
    .catch(() => caches.match(request).then((cached) => {
      if (cached) return cached;
      return caches.match(new URL('./index.html', self.location).toString());
    }));
}

function staleWhileRevalidate(request) {
  return caches.match(request).then((cached) => {
    const network = fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => cached);
    return cached || network;
  });
}

function networkOnly(request) {
  return fetch(request)
    .then(async (response) => {
      if (response && response.ok) {
        const copy = response.clone();
        const cache = await caches.open(CACHE);
        await cache.put(new URL('./tasks.json', self.location).toString(), copy);
      }
      return response;
    })
    .catch(() => new Response(
      JSON.stringify({ offline: true }),
      { status: 503, headers: { 'Content-Type': 'application/json' } }
    ));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const isTasks = url.pathname.endsWith('/tasks.json');
  const isPage = url.pathname.endsWith('.html') || url.pathname.endsWith('/');

  if (isTasks && url.searchParams.has('refresh')) {
    event.respondWith(networkOnly(request));
    return;
  }
  if (isTasks || isPage) {
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(staleWhileRevalidate(request));
});
