// Offline support for the installed gym log (scope ./gym/). build-site.ps1 stamps the version, so every rebuild replaces the cache.
const VERSION = '20261202022458';
const CACHE = 'gym-' + VERSION;
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', '../firebase-config.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('gym-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const put = (req, res) => { if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); } return res; };

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    // The page: network first (revalidated, so a new version shows at once), the saved copy when offline.
    if (req.mode === 'navigate') {
      e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => put('./index.html', res)).catch(() => caches.match('./index.html')));
      return;
    }
    // Config and icons: saved copy first.
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => put(req, res))));
    return;
  }
  // Google Fonts and the pinned Firebase SDK files: saved copy first, so the installed app opens offline.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com'
      || (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => put(req, res))));
  }
});

// The push service (data-tools/push-worker) sends an empty push when a rest ends, also when the app is closed.
// The page left the exercise name and the chosen vibration in the "restinfo" cache.
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let info = {};
    try { const r = await (await caches.open('restinfo')).match('rest'); if (r) info = await r.json(); } catch (err) { /* no info */ }
    // The open app may have shown it already (same tag): don't buzz twice. (Only the app's own ones count, not earlier pushes.)
    const open = await self.registration.getNotifications({ tag: 'rest-timer' });
    if (open.some(n => n.data && !n.data.push && n.data.at > Date.now() - 120000)) return;
    return self.registration.showNotification('זמן המנוחה נגמר', {
      body: info.label ? 'אפשר להתחיל את הסט הבא: ' + info.label : 'אפשר להתחיל את הסט הבא',
      tag: 'rest-timer', renotify: true, vibrate: info.vib || [450], icon: './icon-192.png', badge: './icon-192.png',
      lang: 'he', dir: 'rtl', data: { at: Date.now(), push: true } });
  })());
});

// Tapping the "rest is over" notification brings the gym log back to the front (or opens it).
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => new URL(c.url).pathname.startsWith(new URL('./', self.location.href).pathname));
    return win ? win.focus() : self.clients.openWindow('./');
  }));
});
