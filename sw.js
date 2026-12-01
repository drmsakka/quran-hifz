// خدمة العمل دون إنترنت: تخزين ملفات التطبيق والمصحف والخط.
// الصوت يُخزَّن في IndexedDB، ونموذج التعرف تخزّنه مكتبة transformers.js في ذاكرتها الخاصة (لا نحذفها عند التحديث).
const VERSION = 'hifz-v3.3.0';
const QF_CACHE = 'hifz-qcf'; // خطوط صفحات المصحف: تبقى عبر التحديثات
const ASSETS = [
  './',
  './index.html',
  './align.js',
  './asr-worker.js',
  './manifest.webmanifest',
  './data/quran.json',
  './data/mushaf.json',
  './data/similar.json',
  './fonts/qcf/bsml.woff2',
  './data/tafsir.json',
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
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hifz-') && k !== VERSION && k !== VERSION + '-lib' && k !== QF_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// عزل المصدر (COOP/COEP) ليتمكن نموذج التعرف من استخدام عدة خيوط على المعالج.
// GitHub Pages لا يسمح بضبط الترويسات، فتضيفها خدمة العمل لملفات التطبيق نفسه.
function isolate(res) {
  if (!res || res.type === 'opaque' || res.status === 0) return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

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
  // خط كل صفحة يُحفظ عند أول فتح لها
  if (/\/fonts\/qcf\/p\d+\.woff2$/.test(url.pathname)) {
    e.respondWith(caches.open(QF_CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(
      caches.match('./index.html').then((r) => r || fetch(req)).then(isolate)
    );
    return;
  }
  // سكربتات العمّال (عامل التعرف وخيوط onnxruntime) تحتاج الترويسات نفسها
  if (req.destination === 'worker' || req.destination === 'sharedworker' || /\/vendor\/ort\/.*\.mjs$|asr-worker\.js$/.test(url.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })).then(isolate));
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

// التذكير اليومي: يتحقق المتصفح دورياً، ونذكّر إن لم يُنجز ورد اليوم بعد الوقت المحدد
function idbGet(store, key) {
  return new Promise((res) => {
    const r = indexedDB.open('hifz');
    r.onsuccess = () => { try { const q = r.result.transaction(store).objectStore(store).get(key); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); } catch (e) { res(undefined); } };
    r.onerror = () => res(undefined);
  });
}
async function checkReminder() {
  const rem = await idbGet('kv', 'remind');
  if (!rem || !rem.on) return;
  const now = new Date(), [h, m] = String(rem.time || '20:00').split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
  const key = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const days = (await idbGet('kv', 'days')) || [];
  if (days.includes(key)) return;
  const last = await idbGet('kv', 'lastNotif');
  if (last === key) return;
  await self.registration.showNotification('ورد اليوم', { body: 'لم تُنجز ورد حفظ القرآن اليوم بعد.', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'hifz-daily', lang: 'ar', dir: 'rtl' });
  const r = indexedDB.open('hifz'); r.onsuccess = () => { try { r.result.transaction('kv', 'readwrite').objectStore('kv').put(key, 'lastNotif'); } catch (e) {} };
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'hifz-daily') e.waitUntil(checkReminder()); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => cs.length ? cs[0].focus() : self.clients.openWindow('./')));
});
