const CACHE = 'agenda-2', FICHIERS = ['./', 'app.css', 'app.js', 'donnees.js', 'moteur.js', 'guides.js', 'config.js', 'supabase.js', 'police.woff2', 'manifest.webmanifest', 'icone-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('agenda-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Réseau d'abord, copie locale sans connexion. Les données ne passent pas ici.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(e.request, c))); } return r; }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
self.addEventListener('push', e => { let m = {}; try { m = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(m.titre || 'Agenda', { body: m.texte || '', tag: m.cle || 'agenda', icon: 'icone-192.png', badge: 'icone-192.png', data: m.cle === 'dimanche' ? '#dimanche' : '#agenda' })); });
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { const f = l.find(c => c.url.startsWith(self.registration.scope)); if (f) { f.postMessage({ aller: e.notification.data }); return f.focus(); } return clients.openWindow('./' + e.notification.data); })); });
