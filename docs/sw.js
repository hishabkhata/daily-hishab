/* Daily Hishab — offline support. The whole app is stored on the device at install, so it opens instantly and
   works with no connection. >>> Raise BUILD every time you upload changed files (also after editing config.js). <<< */
const VERSION = '1.0', BUILD = 33;            // the app stays "1.0"; BUILD is the upload counter — raise it on every upload
const CACHE = 'dhapp-' + VERSION + '-' + BUILD;
const FILES = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'css/app.css',
  'js/theme.js', 'js/app.js', 'js/util.js', 'js/store.js', 'js/ledger.js', 'js/cards.js', 'js/tax.js', 'js/taxreport.js', 'js/actions.js', 'js/sync.js', 'js/account.js', 'js/ads.js', 'js/billing.js',
  'js/importer.js', 'js/ui.js', 'js/form.js', 'js/pages.js', 'js/pages2.js', 'js/settings.js', 'js/gate.js', 'js/share.js', 'js/xlsx.js', 'js/export.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.indexOf('dhapp-') === 0 && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;                 // Google, ads, the Registry: straight to the network
  if (/\/(about|privacy|pro)\.html$/.test(url.pathname) || url.pathname.indexOf('/.well-known/') >= 0) return;
  if (req.mode === 'navigate') { e.respondWith(caches.match('index.html', { cacheName: CACHE }).then(r => r || fetch(req))); return; }
  e.respondWith(caches.match(req, { cacheName: CACHE, ignoreSearch: true }).then(r => r || fetch(req)));
});
