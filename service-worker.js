// アプリ本体と Firebase SDK をキャッシュし、オフラインでも起動できるようにする
const CACHE_NAME = 'nexus-cache-v5';
const FIREBASE_VER = '10.12.2';
const APP_SHELL = [
    './',
    './index.html',
    './style.css',
    './app.js',
    './firebase-config.js',
    './manifest.json',
    './icon.svg',
    `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-app.js`,
    `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-auth.js`,
    `https://www.gstatic.com/firebasejs/${FIREBASE_VER}/firebase-firestore.js`
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(APP_SHELL)));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
    );
    self.clients.claim();
});

// 自サイトのファイル & Firebase SDK のみ扱う（Firestore/Auth の通信はSDKに任せる）
self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    const isSelf = url.origin === self.location.origin;
    const isSdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
    if (!isSelf && !isSdk) return;

    // アプリ本体（自サイト）：ネットワーク優先。オンラインなら常に最新版、オフライン時のみキャッシュ
    if (isSelf) {
        event.respondWith(
            fetch(req).then(res => {
                if (res && res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then(c => c.put(req, copy));
                }
                return res;
            }).catch(async () => {
                const cache = await caches.open(CACHE_NAME);
                return (await cache.match(req, { ignoreSearch: true }))
                    || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
            })
        );
        return;
    }

    // Firebase SDK（バージョン固定で中身は変わらない）：キャッシュ優先
    event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
            const cached = await cache.match(req);
            if (cached) return cached;
            const res = await fetch(req);
            if (res && res.ok) cache.put(req, res.clone());
            return res;
        })
    );
});
