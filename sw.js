// Garde la page et les modèles dans le téléphone : la fois suivante, elle marche sans Internet.
const PAGE = 'dd-page-9', LOURD = 'dd-modeles-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('dd-') && k !== PAGE && k !== LOURD) await caches.delete(k);
  const l = await caches.open(LOURD);                         // anciens modèles, remplacés par les versions _v2
  for (const m of ['visage_detection.onnx', 'visage_empreinte.onnx']) await l.delete(new URL('modeles/' + m, registration.scope).href);
  for (const q of await l.keys()) if (q.url.includes('/lib/ocr/')) await l.delete(q);
  await clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const lourd = /\/(lib|modeles)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(lourd ? LOURD : PAGE);
    if (lourd) { const r = await c.match(e.request); if (r) return r; }
    try { const r = await fetch(e.request); if (r.status === 200) c.put(e.request, r.clone()).catch(() => {}); return r; }
    catch (x) { const r = await c.match(e.request, { ignoreSearch: true }); if (r) return r; throw x; }
  })());
});
