/* مبني — service worker
   - بيخلي التطبيق يفتح من غير إنترنت (نسخة مخزّنة من الصفحة)
   - بيستقبل إشعارات الويب ويعرضها
   - بيفتح التطبيق لما المستخدم يدوس على الإشعار
   ملحوظة: طلبات السيرفر (Cloudflare Worker) مش بتتخزّن ومش بتتعدّل.
*/

const CACHE = 'mabni-shell-v1';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(url => cache.add(new Request(url, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (_) { return; }
  if (url.origin !== self.location.origin) return;

  // صفحات التطبيق: جرّب الشبكة الأول، وارجع للنسخة المخزّنة لو مفيش اتصال.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put('./index.html', fresh.clone()).catch(() => {});
        }
        return fresh;
      } catch (_) {
        const cached = (await caches.match('./index.html')) || (await caches.match('./'));
        return cached || Response.error();
      }
    })());
    return;
  }

  // باقي ملفات الموقع: من الكاش لو موجود، وإلا من الشبكة وبيتخزّن.
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (_) {
      return cached || Response.error();
    }
  })());
});

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_) {
    try { data = { body: event.data.text() }; } catch (__) { data = {}; }
  }

  const title = (data && data.title) || 'مبني';
  const body = (data && data.body) || 'عندك حاجة جديدة في مبني.';
  const options = {
    body: body,
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: (data && data.tag) || 'mabni',
    renotify: true,
    data: { url: (data && data.url) || './' }
  };

  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // التطبيق المفتوح بيستقبل الرسالة دي ويقول للمستخدم إن الإشعار وصل.
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach(client => {
      try { client.postMessage({ type: 'mabni-push' }); } catch (_) {}
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      if ('focus' in client) {
        try { await client.focus(); return; } catch (_) {}
      }
    }
    if (self.clients.openWindow) return self.clients.openWindow(target);
  })());
});
