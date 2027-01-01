/* MusicViz OLED — Service Worker
   오프라인 우선(offline-first): 미리 캐시한 자산으로 즉시 응답하고,
   뒤에서 최신본을 받아 캐시를 조용히 갱신한다. */
'use strict';

const CACHE = 'musicviz-oled-v3';
const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

function isSameOriginHttp(url) {
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === self.location.origin;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;

  // GET 이외(POST 등)는 그대로 통과
  if (request.method !== 'GET') return;

  // blob: / data: / 확장 프로그램 등 http(s)가 아닌 요청은 그대로 통과
  let url;
  try { url = new URL(request.url); } catch (err) { return; }
  if (!isSameOriginHttp(url)) return; // 다른 출처 요청도 건드리지 않는다

  // 백그라운드 갱신용 네트워크 요청 (이벤트 수명 동안 살려 둔다)
  const network = fetch(request).then((res) => {
    if (res && res.ok && res.type === 'basic') {
      const copy = res.clone();
      caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return res;
  }).catch(() => null);
  event.waitUntil(network);

  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached; // 오프라인 우선: 캐시에 있으면 즉시 응답
        return network.then((res) => {
          if (res) return res;
          // 오프라인인데 캐시에도 없을 때: 페이지 이동이면 index.html로 폴백
          if (request.mode === 'navigate') {
            return cache.match('./index.html').then((fallback) =>
              fallback || new Response('오프라인 상태입니다.', {
                status: 503,
                headers: { 'Content-Type': 'text/plain; charset=utf-8' },
              })
            );
          }
          return new Response('', { status: 504, statusText: 'Offline' });
        });
      })
    )
  );
});
