// Offline reading for the briefing. Pages come from the network when there is one, so a new
// edition always shows up, and from the saved copy when there is not.

// v2: every saved page now carries the time it was saved.
const VERSION = 'v2';
const PAGES = `pages-${VERSION}`;
const FILES = `files-${VERSION}`;
const MAX_PAGES = 60;
const MAX_FILES = 250;
const SLOW_NETWORK_MS = 4000;

// The date of the newest edition. The app asks for it to find out whether the page on screen has been
// overtaken, so the answer must come from the network every time and is never saved or answered here.
const NEWEST_EDITION = '/latest.json';

// When a page was saved, kept on the saved copy itself.
const SAVED_AT = 'X-Saved-At';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name !== PAGES && name !== FILES) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

// Oldest entries go first: a cache lists its keys in the order they were added.
async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((key) => cache.delete(key)));
}

const isBuiltFile = (url) => url.pathname.startsWith('/_next/static/') || /\.(?:png|svg|ico|woff2)$/.test(url.pathname);

// Scripts, styles, fonts and icons never change under the same address, so a saved copy is always right.
async function builtFile(request) {
  const cache = await caches.open(FILES);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

// A response's headers cannot be changed, so this is the same response again with the headers it should have.
function withHeaders(response, change) {
  const headers = new Headers(response.headers);
  change(headers);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// The copy that goes into the cache, with the time written on it so that the app can say how old it is.
const forSaving = (response) => withHeaders(response, (headers) => headers.set(SAVED_AT, new Date().toISOString()));

// A page answered from the saved copy tells the app so. Server-Timing is the one response header a page can
// read about itself (performance.getEntriesByType('navigation')[0].serverTiming), and it is still there
// however long the app takes to start. `why` is "offline" (no network) or "slow" (no answer in time).
// Read by savedCopyFrom in lib/edition-day.ts and shown by components/EditionNotice.tsx.
function asSavedCopy(saved, why) {
  return withHeaders(saved, (headers) => {
    headers.append('Server-Timing', `saved-copy;desc="${headers.get(SAVED_AT) ?? ''}", saved-because;desc=${why}`);
  });
}

function offlinePage() {
  const html = `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline | AI Briefing</title>
<body style="margin:0;padding:2rem 1.25rem;font:1.125rem/1.6 Georgia,serif;background:#20382e;color:#e9ebe2">
<h1 style="font:800 2rem/1.1 system-ui,sans-serif;margin:0 0 1rem">No connection</h1>
<p>This page has not been saved on this device yet. Editions you have already opened can be read offline.</p>
<p><a href="/" style="color:#8fd4b4">Open the latest saved edition</a></p></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function page(event) {
  const cache = await caches.open(PAGES);
  const saved = await cache.match(event.request, { ignoreSearch: true, ignoreVary: true });

  const fresh = fetch(event.request).then(async (response) => {
    if (response.ok && !response.redirected) {
      await cache.put(event.request, forSaving(response.clone()));
      await trim(PAGES, MAX_PAGES);
    }
    return response;
  });

  if (!saved) return fresh.catch(offlinePage);

  // With a saved copy in hand, a slow or dead connection should not keep the reader waiting.
  // A slow network is left to finish in the background, so the copy is up to date next time.
  event.waitUntil(fresh.catch(() => undefined));
  return new Promise((resolve) => {
    // The saved copy can be handed over only once, so whichever happens first is the answer.
    let answered = false;
    const answer = (make) => {
      if (answered) return;
      answered = true;
      clearTimeout(timer);
      resolve(make());
    };
    const timer = setTimeout(() => answer(() => asSavedCopy(saved, 'slow')), SLOW_NETWORK_MS);
    fresh.then(
      (response) => answer(() => response),
      () => answer(() => asSavedCopy(saved, 'offline')),
    );
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Left alone entirely: the browser asks the network itself, and nothing saved can stand in for the answer.
  if (url.pathname === NEWEST_EDITION) return;

  if (request.mode === 'navigate') event.respondWith(page(event));
  else if (isBuiltFile(url)) event.respondWith(builtFile(request));
  // Everything else (the app's in-page navigation data) goes to the network as usual.
});

// The app names the pages worth keeping (today's briefing and deep dive). Each is saved along with
// the scripts, styles and fonts it loads, so it opens later with no connection at all.
async function saveForOffline(pages) {
  const pageCache = await caches.open(PAGES);
  const fileCache = await caches.open(FILES);

  for (const address of pages) {
    try {
      const url = new URL(address, self.location.origin);
      if (url.origin !== self.location.origin || url.pathname === NEWEST_EDITION) continue;
      const response = await fetch(url.href);
      if (!response.ok || response.redirected) continue;
      const html = await response.clone().text();
      await pageCache.put(url.href, forSaving(response));

      const files = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? []);
      await Promise.all(
        [...files].map(async (file) => {
          if (await fileCache.match(file)) return;
          const fetched = await fetch(file);
          if (fetched.ok) await fileCache.put(file, fetched);
        }),
      );
    } catch {
      // No connection right now: the next visit tries again.
    }
  }

  await trim(PAGES, MAX_PAGES);
  await trim(FILES, MAX_FILES);
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data?.type !== 'save-for-offline' || !Array.isArray(data.pages)) return;
  event.waitUntil(saveForOffline(data.pages.filter((address) => typeof address === 'string').slice(0, 20)));
});
