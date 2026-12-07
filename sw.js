/* Alphabet Arcade service worker. Bump VERSION whenever any app file or media changes. */
importScripts('./words.js');
const VERSION = 'v1.5.0';
const CACHE = 'alphabet-arcade-' + VERSION;
const SCOPE = self.registration.scope;
const ASSETS = ['./','index.html','style.css','app.js','words.js','manifest.webmanifest',
  'icons/icon-180.png','icons/icon-192.png','icons/icon-512.png',
  ...Object.values(PICTURES),
  ...WORDS.map(([word]) => 'audio/' + word + '.mp3')];
const ASSET_URLS = new Set(ASSETS.map(a => new URL(a, SCOPE).href));

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
    const variants = await Promise.all(ASSETS.map(async path => {
      const canonical = new URL(path, SCOPE);
      const alternate = path.startsWith('audio/') ? path.replace(/^audio/, 'Audio') :
        path.startsWith('icons/') ? path.replace(/^icons/, 'Icons') : '';
      if (!alternate) return [new Request(canonical, {cache:'reload'})];
      for (const candidate of [alternate,path]) {
        const result = await fetch(new Request(new URL(candidate,SCOPE), {cache:'reload'}));
        if (result.ok && !/text\/html/i.test(result.headers.get('content-type') || ''))
          return [canonical, new URL(alternate,SCOPE), result];
      }
      throw new Error('Missing asset: ' + path);
    }));
    await Promise.all(variants.map(([a,b,r]) => r
      ? Promise.all([cache.put(a,r.clone()),cache.put(b,r)]) : cache.add(a)));
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith('alphabet-arcade') && key !== CACHE) await caches.delete(key);
  }
  await self.clients.claim();
})()));

/* Safari media elements ask for byte ranges; answer them from the cached file. */
async function rangeResponse(range, saved) {
  const data = await saved.arrayBuffer(), size = data.byteLength;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(range);
  const bad = () => new Response(null, {status:416, headers:{'Content-Range':'bytes */' + size}});
  if (!m || (!m[1] && !m[2])) return bad();
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return bad();
  return new Response(data.slice(start, end + 1), {status:206, headers:{
    'Content-Type':'audio/mpeg', 'Accept-Ranges':'bytes',
    'Content-Range':`bytes ${start}-${end}/${size}`, 'Content-Length':String(end - start + 1)}});
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url); url.search = '';
  const isPage = request.mode === 'navigate' && url.href.startsWith(SCOPE);
  const alias = new URL(url.href);
  if (alias.pathname.startsWith(new URL('Audio/',SCOPE).pathname)) alias.pathname = alias.pathname.replace(/\/Audio\//,'/audio/');
  if (alias.pathname.startsWith(new URL('Icons/',SCOPE).pathname)) alias.pathname = alias.pathname.replace(/\/Icons\//,'/icons/');
  if (!ASSET_URLS.has(alias.href) && !isPage) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(ASSET_URLS.has(alias.href) ? alias.href : new URL('./', SCOPE).href);
    if (!saved) return fetch(request);
    const range = request.headers.get('Range');
    return range ? rangeResponse(range, saved) : saved;
  })());
});
