// OPS Reimbursement - Service Worker
const CACHE_NAME = 'ops-cache-v3';
const OFFLINE_URL = '/offline.html';

const IS_LOCAL_DEV =
  ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname) ||
  /^192\.168\.|^10\./.test(self.location.hostname);

// Asset statis yang akan di-precache saat install (hanya di produksi)
const PRECACHE_ASSETS = [
  OFFLINE_URL,
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
];

// Install: precache asset penting di produksi & langsung aktifkan worker terbaru
self.addEventListener('install', (event) => {
  if (!IS_LOCAL_DEV) {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
    );
  }
  self.skipWaiting();
});

// Activate: hapus seluruh cache versi lama (dan hapus semua cache di local dev)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => IS_LOCAL_DEV || name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

// Fetch: bypass total di local dev; di produksi Network-only untuk HTML/API
// dan Network-First untuk /_next/static/ agar tidak pernah menyajikan JS/CSS basi (hydration mismatch)
self.addEventListener('fetch', (event) => {
  if (IS_LOCAL_DEV) return;

  const { request } = event;

  if (request.method !== 'GET') return;
  if (!request.url.startsWith('http')) return;

  const url = new URL(request.url);

  // Navigasi HTML → selalu ambil terbaru dari server; fallback offline.html jika putus koneksi
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // API & RSC data requests → Network only
  if (url.pathname.startsWith('/api/') || request.headers.get('RSC') === '1') {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          JSON.stringify({ error: 'Anda sedang offline' }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Ikon & offline.html → Cache-first
  if (url.pathname.startsWith('/icons/') || url.pathname === OFFLINE_URL) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) return cachedResponse;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Next.js static chunks → Network-first (browser HTTP immutable cache tetap cepat,
  // fallback ke SW cache hanya saat offline agar tidak pernah bentrok hydration)
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || new Response('', { status: 503 })))
    );
  }
});
