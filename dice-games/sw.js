// Offline support for the home screen and every game. Pages come from the network first so updates arrive;
// the stored copy is used only offline. When sounds, icons or fonts change, raise the number in V.
// The separate Football (fd-), Basketball (bd-) and Baseball (bsb-) apps share this address, so only ever
// delete this app's own caches (dice-...).
const V = 'dice-v1';
const SHELL = ['./', './shared.js', './manifest.webmanifest', './fonts/archivo.woff2', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  './football/', './football/online.html', './football/icon-192.png', ...['whistle', 'kick', 'hit', 'dice', 'coin', 'horn', 'doink', 'drums'].map(x => `./football/sounds/${x}.mp3`),
  './basketball/', ...['cash', 'swish', 'rim', 'cheer'].map(x => `./basketball/${x}.mp3`),
  './baseball/', ...['bat', 'glove', 'umpire', 'organ', 'homer', 'cheer', 'groan', 'dice'].map(x => `./baseball/sounds/${x}.mp3`)];
const store = () => caches.open(V);
self.addEventListener('install', e => { e.waitUntil(store().then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dice-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// If something else cleared our copy, put it back the next time the app is opened online.
const refill = () => store().then(async c => { for (const u of SHELL) if (!(await c.match(u))) await c.add(u).catch(() => {}); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), mine = url.origin === location.origin;
  if (mine && (req.mode === 'navigate' || /(\/|\.html|\/shared\.js)$/.test(url.pathname))) {
    const at = url.origin + url.pathname.replace(/index\.html$/, '');
    const net = fetch(url.origin + url.pathname, { cache: 'no-store', credentials: 'same-origin' });
    e.respondWith(net.then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(store().then(x => x.put(at, c))); } return r; })
      .catch(() => store().then(x => x.match(at)).then(r => r || store().then(x => x.match('./')))));
    if (req.mode === 'navigate') e.waitUntil(net.then(refill).catch(() => {}));
    return;
  }
  // Icons, sounds, fonts and team logos: stored copy first. Anything else (online games): leave alone, always live.
  if (!mine && !/(fonts\.(googleapis|gstatic)|a\.espncdn)\.com$/.test(url.hostname)) return;
  e.respondWith(store().then(x => x.match(req)).then(hit => hit || fetch(req).then(r => {
    if (r.status === 200 || r.type === 'opaque') { const c = r.clone(); store().then(x => x.put(req, c)); }
    return r;
  })));
});

// Turn notifications for online football. They are addressed to the separate Football Dice app, so point them here.
const here = u => { const q = new URL(u || './', self.registration.scope).search; return new URL('football/online.html' + q, self.registration.scope).href; };
self.addEventListener('push', e => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (_) { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || 'Football Dice', { body: m.body || '', tag: m.tag, data: { url: here(m.url) }, icon: './icons/icon-192.png', badge: './icons/icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = here(e.notification.data && e.notification.data.url);
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async cs => {
    cs = cs.filter(c => c.url.startsWith(self.registration.scope));
    const on = cs.find(c => c.url.includes('/football/online.html'));
    if (on) { on.postMessage({ type: 'open', url }); return on.focus ? on.focus().catch(() => {}) : null; }
    if (cs[0] && cs[0].navigate) { try { const c = await cs[0].navigate(url); return c && c.focus(); } catch (_) {} }
    return clients.openWindow(url);
  }));
});
