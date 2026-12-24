/**
 * Service worker HousePlan.
 * Стратегия «сначала сеть»: онлайн всегда грузится свежая версия с GitHub Pages,
 * копия кладётся в кэш; без сети приложение открывается из кэша.
 * Файлы попадают в кэш по мере использования (3D — после первого открытия 3D-вида).
 */
const CACHE = 'houseplan-1.10.0';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const font = url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com');
  if (!sameOrigin && !font) return;

  if (font) {
    // шрифты меняются редко — сначала кэш
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    // no-cache — сверять файл с сервером, а не брать из HTTP-кэша браузера: после обновления
    // сайта нельзя получить половину модулей старыми (GitHub Pages разрешает кэш на 10 минут)
    // модули ждём дольше: на медленной сети часть модулей из старого кэша и часть свежих
    // после обновления сайта не стыкуются («does not provide an export named …»)
    Promise.race([fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }), timeout(req.destination === 'script' ? 20000 : 6000)])
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req, { ignoreSearch: true })
          // index.html — только для страниц; модуль или картинка без сети получают ошибку сети,
          // а не HTML (иначе вместо понятной ошибки — «неверный MIME-тип»)
          .then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())),
      ),
  );
});
