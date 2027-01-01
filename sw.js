const CACHE_NAME = 'gymlog-oled-v3';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './exercise-icons.js',
  './exercises.js',
  './app.js',
  './pose-analyzer.js',
  './manifest.json',
  './icon-180.png',
  './icon-512.png',
  './vendor/mediapipe/vision_bundle.mjs',
  './vendor/mediapipe/wasm/vision_wasm_internal.js'
];

const VENDOR_BINARY_ASSETS = [
  './vendor/mediapipe/pose_landmarker_lite.task',
  './vendor/mediapipe/wasm/vision_wasm_internal.wasm'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(CORE_ASSETS);
        // Pre-cache offline MediaPipe binary model & WASM for airplane-mode analysis
        await Promise.allSettled(
          VENDOR_BINARY_ASSETS.map((asset) => cache.add(asset))
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(event.request)
        .then((response) => {
          if (!response || response.status !== 200 || response.type === 'opaque') {
            return response;
          }
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return response;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('', { status: 504, statusText: 'Offline' });
        });
    })
  );
});
