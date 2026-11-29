/* 지름신 퇴치소 서비스 워커: 인터넷이 끊겨도 첫 화면이 열리게 한다.
   - 네트워크 우선: 연결되어 있으면 늘 서버에서 새로 받아 오므로 새 버전이 곧바로 보인다.
     받아 온 것은 캐시에 넣어 두고, 연결이 끊겼을 때만 캐시에서 꺼낸다.
   - 같은 주소(jirumsin.com)의 GET 요청만 다룬다. Umami 통계, 구글 글꼴 같은 바깥 요청은 손대지 않는다.
   - 캐시 구조를 바꿀 때만 CACHE 이름의 숫자를 올린다. 앱을 고칠 때마다 올릴 필요는 없다. */
const CACHE = 'jirumsin-v1';
const SHELL = ['./', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
// 연결이 아주 느릴 때 이 시간(밀리초)이 지나도록 응답이 없으면 캐시를 먼저 보여 준다
const SLOW_MS = 4000;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('jirumsin-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(networkFirst(event, req, url));
});

// 첫 화면은 ?utm_source= 같은 꼬리표가 붙어도 한 벌만 담아 둔다
function cacheKey(req, url) {
  if (req.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) return './';
  return url.origin + url.pathname;
}

async function networkFirst(event, req, url) {
  const key = cacheKey(req, url);
  const cache = await caches.open(CACHE);
  // 화면(HTML)은 서버에 바뀌었는지 꼭 물어본다. 안 바뀌었으면 304로 짧게 끝난다.
  const net = fetch(req, req.mode === 'navigate' ? { cache: 'no-cache' } : undefined)
    .then(res => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        event.waitUntil(cache.put(key, copy));
      }
      return res;
    });
  const cached = await cache.match(key, { ignoreSearch: true });
  if (!cached) {
    try { return await net; }
    catch (e) { return offlineFallback(req, cache); }
  }
  // 캐시가 있으면 네트워크를 기다리되, 너무 늦거나 실패하면 캐시를 보여 준다
  let timer;
  const slow = new Promise(resolve => { timer = setTimeout(() => resolve(cached), SLOW_MS); });
  try {
    return await Promise.race([net, slow]);
  } catch (e) {
    return cached;
  } finally {
    clearTimeout(timer);
    net.catch(() => {}); // 늦게 실패해도 오류를 남기지 않는다
  }
}

async function offlineFallback(req, cache) {
  if (req.mode === 'navigate') {
    const home = await cache.match('./');
    if (home) return home;
  }
  return new Response('', { status: 504, statusText: 'Offline' });
}
