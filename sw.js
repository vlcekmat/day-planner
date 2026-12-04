// Network-first for the app's own files (always fresh when online), cache fallback when offline.
const CACHE = 'dayplanner-v84';
const SHELL = ['js/version.js', 'js/icloud.js', 'js/vendor/ical.min.js', './', 'index.html', 'styles.css', 'js/app.js', 'js/store.js', 'js/util.js', 'js/plan.js', 'js/planner.js', 'js/travel.js', 'js/calendar.js', 'js/i18n.js', 'js/actions.js', 'js/tasks.js', 'js/items.js', 'js/settings.js', 'js/week.js', 'js/blocks.js', 'js/details.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
