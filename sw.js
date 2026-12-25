// Offline support: the app files come from the cache first; fonts are cached the first time they load.
const V = 'fd-v54';
const SHELL = ['./', './index.html', './online.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './sounds/whistle.mp3', './sounds/kick.mp3', './sounds/hit.mp3', './sounds/dice.mp3', './sounds/coin.mp3', './sounds/horn.mp3', './sounds/trombone.mp3', './sounds/drums.mp3'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fd-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The app's pages (opened, or fetched by the app's update check): always from the network so updates arrive;
  // the stored copy only when there's no connection. A plain request with no-store skips every other cache.
  const isPage = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isPage && url.origin === location.origin) {
    const page = url.pathname.endsWith('online.html') ? './online.html' : './index.html';
    e.respondWith(fetch(url.origin + url.pathname + url.search, {cache: 'no-store', credentials: 'same-origin'})
      .then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(page, c)); } return r; })
      .catch(() => caches.match(page)));
    return;
  }
  // Game data (the Supabase server) and anything else not ours or the fonts: never touch it, always live.
  if (url.origin !== location.origin && !/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return;
  // Everything else of ours (icons, fonts): cache first.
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
    // An open app window: tell it which game/league to open (reliable on iPhone), then bring it forward.
    for (const c of cs) { c.postMessage({ type: 'open', url }); return c.focus ? c.focus().catch(() => {}) : null; }
    return clients.openWindow(url);
  }));
});
