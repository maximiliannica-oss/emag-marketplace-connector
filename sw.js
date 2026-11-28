// Service worker pentru instalarea pe telefon / PC.
// - La instalare descarcă tot: aplicația și toate fișierele de întrebări și fișe din data/index.json,
//   deci după prima deschidere merge complet fără internet.
// - La fiecare deschidere încearcă rețeaua (ca să apară întrebările noi); dacă rețeaua lipsește
//   sau răspunde greu, folosește copia salvată.
// - Nu salvează niciodată un răspuns redirecționat (de ex. pagina unui login în fața site-ului când
//   sesiunea a expirat) peste date.
const CACHE = 'rezi-v6';
const TIMP_RETEA = 4000; // ms; după atât se folosește copia salvată
// Fără 'index.html': unele gazde statice (de ex. Cloudflare Pages) îl redirecționează la '/', iar un răspuns redirecționat nu se salvează
// (vezi bun()), ceea ce făcea ca instalarea service worker-ului să eșueze și să nu se salveze nimic.
const BAZA = ['./', 'css/style.css', 'js/scor.js', 'js/app.js', 'manifest.webmanifest', 'icon.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
  'data/tematica.json', 'data/index.json'];

const bun = (res) => res && res.ok && !res.redirected && res.type === 'basic';

async function salveaza(cache, url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!bun(res)) throw new Error(url);
  await cache.put(url, res.clone());
  return res;
}

async function precache() {
  const cache = await caches.open(CACHE);
  await Promise.all(BAZA.map((u) => salveaza(cache, u)));
  const idx = await (await cache.match('data/index.json')).json();
  const date = [...(idx.fisiere || []), ...(idx.fise || []), ...(idx.explicatii || []), ...(idx.deDiscutat ? [idx.deDiscutat] : [])].map((f) => 'data/' + f);
  // Fișierele de date: dacă unul eșuează, instalarea nu se oprește (se completează la următoarea deschidere online).
  await Promise.allSettled(date.map((u) => salveaza(cache, u)));
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const cheie = req.mode === 'navigate' ? './' : req;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const salvat = await cache.match(cheie, { ignoreSearch: true });

    const retea = (req.mode === 'navigate' ? fetch(req) : fetch(req, { cache: 'no-cache' })).then((res) => {
      if (bun(res)) {
        cache.put(cheie, res.clone());
        // index.json nou → descarcă și fișierele noi de întrebări
        if (url.pathname.endsWith('/data/index.json')) res.clone().json().then((idx) =>
          [...(idx.fisiere || []), ...(idx.fise || []), ...(idx.explicatii || []), ...(idx.deDiscutat ? [idx.deDiscutat] : [])].forEach((f) =>
            cache.match('data/' + f).then((m) => m || salveaza(cache, 'data/' + f).catch(() => {}))));
      }
      return res;
    });

    if (!salvat) return retea; // nimic salvat încă: așteaptă rețeaua
    // Pagina de login (sesiune expirată) trebuie să ajungă la utilizator când e online.
    const asteptat = retea.then((res) => (bun(res) || req.mode === 'navigate' ? res : salvat), () => salvat);
    const limita = new Promise((r) => setTimeout(() => r(salvat), TIMP_RETEA));
    return Promise.race([asteptat, limita]);
  })());
});
