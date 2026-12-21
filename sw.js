/* مهامي — يشغّل التطبيق بدون نت، ويحوّل روابط /cal/*.ics لملفات تقويم */
const V = 'mahami-v10';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'parse.js', 'sync.js', 'adhan.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

function decode(b) {
  b = b.replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
  const s = atob(b), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new TextDecoder().decode(u);
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;

  // ملف تقويم يتولّد من الرابط نفسه
  if (/\/cal\/[A-Za-z0-9_-]+\.ics$/.test(u.pathname)) {
    let body = '';
    try { body = decode(u.searchParams.get('d') || ''); } catch (err) {}
    const name = u.pathname.split('/').pop();
    e.respondWith(new Response(body, { headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + name + '"',
      'Cache-Control': 'no-store'
    } }));
    return;
  }

  // الصفحة: من الشبكة إذا متاحة، وإلا من النسخة المحفوظة
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put('index.html', c)); }
      return r;
    }).catch(() => caches.match('index.html')));
    return;
  }

  // الملفات: من المحفوظ فوراً، ويتحدث المحفوظ بالخلفية
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
