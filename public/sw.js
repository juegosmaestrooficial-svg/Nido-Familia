// Service worker de Nido: permite instalar la app, usarla sin conexión y recibir los avisos (Web Push).
// La versión la pone scripts/armar-web.sh en cada publicación; así se borran las copias viejas.
const VERSION = 'dev';
const CACHE = 'nido-' + VERSION;
const SHELL = ['/', '/index.html', '/manifest.json', '/icons/icon-192.png', '/icons/icon-512.png'];
const ICON = '/icons/icon-192.png', BADGE = '/icons/badge-96.png';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL).catch(() => {});
    try {
      const lista = await (await fetch('/precache.json', { cache: 'no-store' })).json();
      await Promise.all(lista.map((u) => c.add(u).catch(() => {})));
    } catch (err) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__/')) return;

  // Páginas: primero internet, pero si en 3,5 s no responde, la copia guardada (la app es la misma página).
  if (url.pathname.startsWith('/demo')) return; // la demo no se guarda: así nunca se confunde con la app de verdad
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const red = fetch(req, { cache: 'no-store' }).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/index.html', copy)); } return r; });
      const espera = new Promise((res) => setTimeout(res, 3500, null));
      const r = await Promise.race([red.catch(() => null), espera]);
      if (r) return r;
      return (await caches.match('/index.html')) || red;
    })());
    return;
  }
  // Archivos propios (código, estilos, letra, iconos): copia guardada primero.
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return r;
  })));
});

/* ---------- Avisos (Web Push) ----------
 * El envío (scripts/avisos.mjs) manda { t: título, b: texto, tag, id: entrega, url }.
 * Con "id", la notificación trae el botón "Repetir en 5 min" (Android; en iPhone se abre la app). */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { t: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.t || 'Nido', {
    body: d.b || '', icon: ICON, badge: BADGE, tag: d.tag || undefined, renotify: true,
    requireInteraction: true, vibrate: [250, 120, 250, 120, 400], data: d, lang: 'es',
    actions: d.id ? [{ action: 'repetir', title: 'Repetir en 5 min' }] : [],
  }));
});

// "Repetir en 5 min" desde la notificación: se apunta en Firestore (colección "repetir") sin abrir la app.
// Las reglas solo lo aceptan si el id corresponde a un aviso enviado de verdad (colección "entregas").
async function repetir(d) {
  try {
    const cfg = await (await fetch('/__/firebase/init.json')).json();
    const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/repetir?documentId=${encodeURIComponent(d.id)}&key=${cfg.apiKey}`;
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { pedido: { timestampValue: new Date().toISOString() } } }) });
    if (!r.ok && r.status !== 409) throw new Error(r.status);
    return self.registration.showNotification('Te lo repito en unos 5 minutos', { body: d.t || '', icon: ICON, badge: BADGE, tag: 'nido-repetir', silent: true });
  } catch (err) {
    return self.registration.showNotification(d.t || 'Nido', { body: 'No se pudo repetir (¿sin conexión?). ' + (d.b || ''), icon: ICON, badge: BADGE, tag: d.tag || undefined, data: d });
  }
}

async function abrir(d) {
  const msg = { type: 'nido-aviso', data: { title: d.t, body: d.b, deliveryId: d.id } };
  const ws = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of ws) { if ('focus' in c) { await c.focus(); c.postMessage(msg); return; } }
  const q = d.id ? `/?aviso=${encodeURIComponent(d.id)}&t=${encodeURIComponent(d.t || '')}&b=${encodeURIComponent(d.b || '')}#hoy` : '/#hoy';
  return self.clients.openWindow(q);
}

self.addEventListener('notificationclick', (e) => {
  const d = e.notification.data || {};
  e.notification.close();
  if (e.action === 'repetir' && d.id) return e.waitUntil(repetir(d));
  if (e.notification.tag === 'nido-repetir') return;
  e.waitUntil(abrir(d));
});
