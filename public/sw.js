/* OJT Pass service worker — keeps the intern pass and logbook usable offline. */
const VERSION = 'ojt-pass-v2'
const STATIC_CACHE = `${VERSION}-static`
const PAGE_CACHE = `${VERSION}-pages`
const PAGE_FALLBACK = '/intern/dashboard'
const PRECACHE = [
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icon.svg',
  '/manifest.webmanifest',
]

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC_CACHE)
    await Promise.allSettled(PRECACHE.map((url) => cache.add(url)))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

// The page reports the files it loaded so the first visit is saved for offline use.
self.addEventListener('message', (event) => {
  const data = event.data
  if (!data || data.type !== 'CACHE_URLS') return
  event.waitUntil((async () => {
    try {
      const origin = self.location.origin
      const urls = Array.isArray(data.urls) ? data.urls : []
      const staticCache = await caches.open(STATIC_CACHE)
      await Promise.allSettled(urls.map(async (raw) => {
        const url = new URL(raw, origin)
        if (url.origin !== origin) return
        const res = await fetch(url.href)
        if (res.ok) await staticCache.put(url.href, res)
      }))
    } catch { /* ignore */ }

    if (typeof data.page === 'string') {
      try {
        const pageUrl = new URL(data.page, self.location.origin)
        if (pageUrl.origin === self.location.origin) {
          const res = await fetch(pageUrl.href, { credentials: 'include' })
          if (res.ok) {
            const pageCache = await caches.open(PAGE_CACHE)
            await pageCache.put(pageUrl.pathname, res.clone())
            await pageCache.put(pageUrl.href, res)
          }
        }
      } catch { /* ignore */ }
    }
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return

  const url = new URL(req.url)
  // Supabase and other outside services always go straight to the network.
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Next.js data requests (RSC) must stay fresh.
  if (url.searchParams.has('_rsc') || req.headers.get('RSC') === '1') return
  if (url.pathname === '/sw.js') return

  // Pages: network first, fall back to the last cached copy when offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req)
        if (res.ok) {
          const pageCache = await caches.open(PAGE_CACHE)
          await pageCache.put(url.pathname, res.clone())
          await pageCache.put(url.href, res.clone())
        }
        return res
      } catch {
        const cached = await caches.match(req, { ignoreSearch: true })
          || await caches.match(url.pathname, { ignoreSearch: true })
          || await caches.match(PAGE_FALLBACK, { ignoreSearch: true })
        if (cached) return cached
        return new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OJT Pass</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;color:#111"><div><h1>You are offline</h1><p>Open OJT Pass once with internet to save it for offline use.</p></div></body>',
          { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        )
      }
    })())
    return
  }

  // Static files (JS, CSS, fonts, icons): serve cache, refresh in the background.
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/zxing_reader.wasm' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const fresh = fetch(req)
          .then(async (res) => {
            if (res.ok) {
              const cache = await caches.open(STATIC_CACHE)
              await cache.put(req, res.clone())
            }
            return res
          })
          .catch(() => cached)
        return cached || fresh
      })
    )
  }
})
