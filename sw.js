/* Static assets only. No HTML, advertisements, APIs or personal data in CacheStorage. */
'use strict';
const CACHE = 'alanhar-static-v1';
const PREFIX = 'alanhar-static-';
const SCOPE = new URL(self.registration.scope).pathname;
const STATIC = new Set([
  '/logo.jpg', '/style.css', '/ext/fonts/fonts.css', '/ext/clinical-polish.css',
  '/ext/fixes.css', '/ext/brand.css', '/ext/services-search.css',
  '/ext/floating-contact.css', '/ext/pwa/icon-192.png', '/ext/pwa/icon-512.png'
]);
function isStatic(request, url) {
  const acceptableQuery = !url.search || /^\?v=\d+$/.test(url.search);
  const relative = url.pathname.slice(SCOPE.length - 1);
  return acceptableQuery && (STATIC.has(relative) || /^\/ext\/fonts\/files\/[a-z0-9-]+\.woff2$/.test(relative)) && !request.headers.has('authorization');
}
function safeToCache(response, url) {
  const type = response.headers.get('content-type') || '';
  const policy = response.headers.get('cache-control') || '';
  const expected = url.pathname.endsWith('.css') ? /^text\/css\b/i : url.pathname.endsWith('.woff2') ? /^(font\/woff2|application\/(font-woff2|octet-stream))\b/i : /^image\//i;
  return response.status === 200 && response.type === 'basic' && !response.redirected && expected.test(type) && !/\b(no-store|private)\b/i.test(policy);
}
self.addEventListener('install', event => { event.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  // Pages and ad resources are network-only with HTTP cache bypassed. Never serve old ads.
  if (request.mode === 'navigate' || /(?:^|\/)periodic-ads(?:[./-]|$)/.test(url.pathname) || /\.html$/i.test(url.pathname)) {
    event.respondWith(fetch(request, {cache:'no-store'}).catch(() => {
      if (request.mode !== 'navigate') return Response.error();
      return new Response('<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>لا يوجد اتصال</title><p>تعذر الاتصال. يرجى الاتصال بالإنترنت وإعادة المحاولة.</p><p>في حالة طارئة اتصل بالطوارئ أو توجه للمستشفى.</p></html>', {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    }));
    return;
  }
  if (!isStatic(request, url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // Omit credentials so cached static responses cannot contain user-specific data.
      const response = await fetch(new Request(request, {credentials:'omit',cache:'no-store'}));
      if (safeToCache(response, url)) { try { await cache.put(request, response.clone()); } catch (_) { /* cache may be unavailable or full */ } }
      return response;
    } catch (_) { return (await cache.match(request)) || Response.error(); }
  })());
});
