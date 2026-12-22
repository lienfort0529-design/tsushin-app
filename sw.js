// アプリの画面をスマホに保存して、電波が弱くても開けるようにする（住宅設備アプリと同じ作り）。
// 画面は保存したものをすぐ出し、裏で新しいものに入れ替える（次に開いたときに反映）。データ（Apps Script）は保存しない
// 画面を直したら CACHE の番号を必ず上げる（上げると全部をそろえて取り直す）
const CACHE = 'tsushin-v13';
const FILES = ['./', 'index.html', 'app.js', 'app.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'logo-mark.png', 'logo-text.png',
  'visit.html', 'visit.css', 'visit.js', 'visit-sync.js', 'calc.html', 'calc.css', 'calc.js'];

// 文字の形・地図の部品（よそのサイトのもの。中身は変わらない）
const EXT = 'tsushin-ext-1', EXT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', e => {
  // reload：ブラウザに残っている古いファイル（最大10分）を使わない
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== EXT).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (EXT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.open(EXT).then(c => c.match(req.url).then(hit => hit || fetch(req.url, { mode: 'cors', credentials: 'omit' }).then(res => {
      if (res.ok) c.put(req.url, res.clone());
      return res;
    }))).catch(() => fetch(req)));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true }).then(hit => {
    const net = fetch(req.url, { cache: 'no-cache' }).then(r => r.redirected ? fetch(req) : r).then(res => {
      return res.ok ? c.put(req, res.clone()).then(() => res) : res;
    });
    if (!hit) return net;
    e.waitUntil(net.catch(() => {}));
    return hit;
  })));
});
