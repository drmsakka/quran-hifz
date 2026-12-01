// خدمة العمل دون إنترنت: تخزين ملفات التطبيق والمصحف والخط.
// الصوت يُخزَّن في IndexedDB، ونموذج التعرف تخزّنه مكتبة transformers.js في ذاكرتها الخاصة (لا نحذفها عند التحديث).
const VERSION = 'hifz-v2.0.0';
const ASSETS = [
  './',
  './index.html',
  './align.js',
  './asr-worker.js',
  './manifest.webmanifest',
  './data/quran.json',
  './fonts/hafs.ttf',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-180.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hifz-') && k !== VERSION && k !== VERSION + '-lib').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // مكتبة التعرف على الصوت من jsDelivr (نسخة مثبّتة) تُحفظ عند أول استخدام لتعمل دون إنترنت
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open(VERSION + '-lib').then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match('./index.html').then((r) => r || fetch(req))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
