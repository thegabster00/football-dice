// Offline support: the app files come from the cache first; fonts are cached the first time they load.
const V = 'fd-v41';
const SHELL = ['./', './index.html', './online.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The page itself: try the network so updates arrive, fall back to the cached copy offline.
  if (req.mode === 'navigate') {
    // no-cache: always ask GitHub whether the page changed, instead of reusing a copy it said could be kept for 10 minutes.
    const page = url.pathname.endsWith('online.html') ? './online.html' : './index.html';
    e.respondWith(fetch(req, {cache: 'no-cache'}).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(page, c)); return r; })
      .catch(() => caches.match(page)));
    return;
  }
  // Everything else (icons, fonts): cache first.
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(V).then(x => x.put(req, c)); }
    return r;
  })));
});

// Turn notifications for online games.
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { title: 'Football Dice', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Football Dice', {
    body: m.body || '', tag: m.tag, data: { url: m.url || './online.html' }, icon: './icon-192.png', badge: './icon-192.png'
  }));
});
// Tapping one opens that game, reusing an open app window if there is one.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './online.html', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    for (const c of cs) if ('navigate' in c) return c.navigate(url).then(w => w && w.focus());
    return clients.openWindow(url);
  }));
});
