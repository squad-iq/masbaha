/* Service Worker — مسبحة المليون استغفار */
const VERSION = 'msbaha-v4.2.0';
const SHELL = `${VERSION}-shell`;
const RUNTIME = 'msbaha-fonts';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/badge-96.png',
  './data/ziyarat.json',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' يتجاوز الذاكرة المؤقتة للمتصفح حتى لا تُخزَّن نسخة قديمة من الملفات
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== RUNTIME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // الخطوط: تُخزّن عند أول تحميل لتعمل دون إنترنت
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith((async () => {
      const cache = await caches.open(RUNTIME);
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
        return res;
      } catch (_) {
        return new Response('', { status: 504 });
      }
    })());
    return;
  }

  if (url.origin !== location.origin) return;

  // صفحات التطبيق: من الذاكرة أولاً ثم تحديث في الخلفية
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const cached = await cache.match('./index.html');
      const net = fetch(req, { cache: 'no-cache' }).then((r) => { if (r.ok) cache.put('./index.html', r.clone()); return r; }).catch(() => null);
      return cached || (await net) || new Response('غير متصل', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const cached = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req, { cache: 'no-cache' }).then((r) => { if (r.ok) cache.put(req, r.clone()); return r; }).catch(() => null);
    return cached || (await net) || new Response('', { status: 504 });
  })());
});

/* ---------- التذكير اليومي عبر المزامنة الدورية ---------- */
function idbOpen() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('msbaha', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) {
  const db = await idbOpen();
  return new Promise((res) => {
    const q = db.transaction('kv').objectStore('kv').get(k);
    q.onsuccess = () => res(q.result);
    q.onerror = () => res(undefined);
  });
}
async function idbSet(k, v) {
  const db = await idbOpen();
  return new Promise((res) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(v, k);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  });
}
const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function maybeRemind() {
  const st = await idbGet('status');
  if (!st || !st.reminder || !st.reminder.on) return;
  const today = dayKey();
  if ((await idbGet('lastNotified')) === today) return;
  const [h, m] = String(st.reminder.time || '20:00').split(':').map(Number);
  const now = new Date();
  if (now.getHours() * 60 + now.getMinutes() < h * 60 + m) return;
  const count = st.date === today ? st.count : 0;
  const daily = st.daily || 2740;
  if (count >= daily) return;
  const left = new Intl.NumberFormat(st.arDigits === false ? 'en-US' : 'ar-EG').format(daily - count);
  await self.registration.showNotification('تذكير ورد الاستغفار', {
    body: `تبقّى ${left} استغفارة لإتمام ورد اليوم`,
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: 'wird',
    dir: 'rtl',
    lang: 'ar',
    vibrate: [100, 50, 100],
  });
  await idbSet('lastNotified', today);
}

self.addEventListener('periodicsync', (e) => {
  if (e.tag === 'wird-reminder') e.waitUntil(maybeRemind());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./');
  })());
});
