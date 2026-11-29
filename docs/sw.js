/* 지름신 퇴치소 서비스 워커: 인터넷이 끊겨도 첫 화면이 열리게 한다.
   - 네트워크 우선: 연결되어 있으면 늘 서버에서 새로 받아 오므로 새 버전이 곧바로 보인다.
     받아 온 것은 캐시에 넣어 두고, 연결이 끊겼을 때만 캐시에서 꺼낸다.
   - 캐시에 담는 것은 SHELL 목록(앱 첫 화면과 홈 화면 아이콘·manifest)뿐이다. 다른 경로는 담지 않는다.
   - 같은 주소(jirumsin.com)의 GET 요청만 다룬다. Umami 통계, 구글 글꼴 같은 바깥 요청은 손대지 않는다.
   - 먼저 시작한 요청의 응답이 늦게 와도, 그보다 나중에 시작한 요청이 이미 캐시에 쓴 더 새 판을 덮지 않는다.
   - 캐시 구조를 바꿀 때만 CACHE 이름의 숫자를 올린다. 앱을 고칠 때마다 올릴 필요는 없다. */
const CACHE = 'jirumsin-v2';
const SHELL = ['./', 'manifest.webmanifest', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
// 캐시 이름표(쿼리와 # 뒤를 뺀 주소). 첫 화면은 ?utm_source= 같은 꼬리표가 붙어도 한 벌만 담는다.
const HOME = new URL('./', self.location).href;
const ALLOWED = new Set(SHELL.map(u => new URL(u, self.location).href));
const INDEX = new URL('index.html', self.location).href;
// 연결이 아주 느릴 때 이 시간(밀리초)이 지나도록 응답이 없으면 캐시를 먼저 보여 준다
const SLOW_MS = 4000;
// 캐시에 넣은 응답이 언제 시작한 요청의 것인지 적어 두는 머리글
const STAMP = 'x-jirumsin-started';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(async u => {
        const started = Date.now();
        const res = await fetch(new Request(u, { cache: 'reload' }));
        if (!res.ok) throw new Error('설치 실패: ' + u);
        await c.put(new URL(u, self.location).href, await stamped(res, started));
      })))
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
  const key = cacheKey(req, url);
  if (key) event.respondWith(networkFirst(event, req, key));
  // 목록 밖의 화면 주소(예: 없는 주소)는 담지 않고, 연결이 끊겼을 때만 첫 화면을 보여 준다
  else if (req.mode === 'navigate') event.respondWith(fetch(req).catch(() => offlineHome()));
  // 그 밖의 같은 주소 요청은 서비스 워커를 거치지 않고 브라우저가 그대로 받는다
});

function cacheKey(req, url) {
  const bare = url.origin + url.pathname;
  if (bare === INDEX) return req.mode === 'navigate' ? HOME : null;
  if (bare === HOME) return req.mode === 'navigate' ? HOME : null;
  return ALLOWED.has(bare) ? bare : null;
}

// 응답에 요청을 시작한 시각을 적어 새 응답으로 만든다(본문은 그대로)
async function stamped(res, started) {
  const headers = new Headers(res.headers);
  headers.set(STAMP, String(started));
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers });
}

// 같은 이름표에 대한 쓰기는 한 줄로 세워, 캐시를 읽고 비교한 뒤 쓰는 사이에 다른 쓰기가 끼지 않게 한다
const queues = new Map();
function putIfNewer(cache, key, res, started) {
  const prev = queues.get(key) || Promise.resolve();
  const job = prev.then(async () => {
    const old = await cache.match(key);
    const oldStarted = old ? Number(old.headers.get(STAMP)) || 0 : 0;
    if (oldStarted > started) return; // 더 나중에 시작한 요청이 이미 썼다
    await cache.put(key, await stamped(res, started));
  }).catch(() => {});
  queues.set(key, job);
  job.then(() => { if (queues.get(key) === job) queues.delete(key); });
  return job;
}

async function networkFirst(event, req, key) {
  const cache = await caches.open(CACHE);
  const started = Date.now();
  // 화면(HTML)은 서버에 바뀌었는지 꼭 물어본다. 안 바뀌었으면 304로 짧게 끝난다.
  const net = fetch(req, req.mode === 'navigate' ? { cache: 'no-cache' } : undefined)
    .then(res => {
      if (res.ok && res.type === 'basic') event.waitUntil(putIfNewer(cache, key, res.clone(), started));
      return res;
    });
  const cached = await cache.match(key);
  if (!cached) {
    try { return await net; }
    catch (e) { return req.mode === 'navigate' ? offlineHome() : new Response('', { status: 504, statusText: 'Offline' }); }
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

async function offlineHome() {
  const home = await caches.match(HOME, { cacheName: CACHE });
  return home || new Response('', { status: 504, statusText: 'Offline' });
}
