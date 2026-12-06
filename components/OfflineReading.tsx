'use client';

import { useEffect } from 'react';

/** The caches public/sw.js keeps: `pages-v2`, `files-v2` and their earlier versions. */
const SAVED_BY_WORKER = /^(?:pages|files)-v\d+$/;

/**
 * Removes the service worker and everything it saved. Used while developing: a worker left on this address by
 * an earlier production build would go on answering with the scripts and styles it saved, and hide every change.
 */
async function retire(workers: ServiceWorkerContainer): Promise<void> {
  try {
    const registrations = await workers.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
    const saved = (await caches.keys()).filter((name) => SAVED_BY_WORKER.test(name));
    await Promise.all(saved.map((name) => caches.delete(name)));
  } catch {
    // Storage is blocked (private browsing): then nothing was saved either.
  }
}

/**
 * Starts the service worker and hands it the pages worth keeping for later, so that an edition
 * opened at home can still be read with no signal. Reading online works without any of this.
 */
export function OfflineReading({ pages }: { pages: string[] }) {
  const list = pages.join('\n');

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const workers = navigator.serviceWorker;
    if (process.env.NODE_ENV !== 'production') {
      void retire(workers);
      return;
    }

    let stopped = false;
    let asked: ServiceWorker | null = null;
    // Each worker is asked once. A worker that replaces another starts with empty caches, so it is asked again.
    const save = (worker: ServiceWorker | null | undefined) => {
      if (stopped || !worker || worker === asked) return;
      asked = worker;
      worker.postMessage({ type: 'save-for-offline', pages: list.split('\n').filter(Boolean) });
    };
    const onNewWorker = () => save(workers.controller);

    workers
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(() => workers.ready)
      .then((registration) => save(registration.active))
      .catch(() => {
        // No service worker (private browsing, an old browser): the pages still load from the network.
      });
    workers.addEventListener('controllerchange', onNewWorker);
    return () => {
      stopped = true;
      workers.removeEventListener('controllerchange', onNewWorker);
    };
  }, [list]);

  return null;
}
