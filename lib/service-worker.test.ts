import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savedCopyFrom } from './edition-day';

/*
  The service worker (public/sw.js) only runs in a production build, in a browser. These tests run the same
  file here against stand-ins for the browser's caches and network, so that what it promises the app is checked
  on every test run: above all the mark on a page answered from the saved copy, which lib/edition-day.ts reads.
*/

const SOURCE = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://briefing.example';

type Asked = string | { url: string };
type Listener = (event: Record<string, unknown>) => void;

/** The address a cache files a request under: saved pages are matched without their query. */
const addressOf = (asked: Asked): string => {
  const url = new URL(typeof asked === 'string' ? asked : asked.url, ORIGIN);
  url.search = '';
  return url.href;
};

class FakeCache {
  readonly entries = new Map<string, Response>();

  async match(asked: Asked): Promise<Response | undefined> {
    return this.entries.get(addressOf(asked))?.clone();
  }

  async put(asked: Asked, response: Response): Promise<void> {
    this.entries.set(addressOf(asked), response);
  }

  async keys(): Promise<{ url: string }[]> {
    return [...this.entries.keys()].map((url) => ({ url }));
  }

  async delete(asked: Asked): Promise<boolean> {
    return this.entries.delete(addressOf(asked));
  }
}

class FakeCaches {
  readonly byName = new Map<string, FakeCache>();

  async open(name: string): Promise<FakeCache> {
    const cache = this.byName.get(name) ?? new FakeCache();
    this.byName.set(name, cache);
    return cache;
  }

  async keys(): Promise<string[]> {
    return [...this.byName.keys()];
  }

  async delete(name: string): Promise<boolean> {
    return this.byName.delete(name);
  }

  saved(name: string, path: string): Response | undefined {
    return this.byName.get(name)?.entries.get(ORIGIN + path)?.clone();
  }
}

const html = (body: string) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });

/** Server-Timing as a page sees it: `performance.getEntriesByType('navigation')[0].serverTiming`. */
function serverTiming(response: Response): { name: string; description: string }[] {
  return (response.headers.get('Server-Timing') ?? '')
    .split(',')
    .map((metric) => metric.trim())
    .filter(Boolean)
    .map((metric) => {
      const [name = '', ...settings] = metric.split(';').map((piece) => piece.trim());
      const description = settings.find((setting) => setting.startsWith('desc='))?.slice('desc='.length) ?? '';
      return { name, description: description.replace(/^"|"$/g, '') };
    });
}

function startWorker() {
  const listeners = new Map<string, Listener>();
  const caches = new FakeCaches();
  const network = vi.fn<(asked: Asked) => Promise<Response>>();
  const self = {
    location: { origin: ORIGIN },
    clients: { claim: async () => undefined },
    skipWaiting: () => undefined,
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  // The clock and the timers are looked up when they are used, so that the test's fake ones are the ones found.
  const run = new Function('self', 'caches', 'fetch', 'setTimeout', 'clearTimeout', 'Date', SOURCE);
  run(
    self,
    caches,
    network,
    (callback: () => void, ms: number) => setTimeout(callback, ms),
    (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
    Date,
  );

  /** Sends an event, and gives back what the worker answered with and the work it asked to be allowed to finish. */
  const send = (type: string, event: Record<string, unknown>) => {
    let answer: Promise<Response> | undefined;
    const unfinished: Promise<unknown>[] = [];
    listeners.get(type)?.({
      ...event,
      respondWith: (response: Response | Promise<Response>) => {
        answer = Promise.resolve(response);
      },
      waitUntil: (work: Promise<unknown>) => unfinished.push(work),
    });
    return { answer, finish: () => Promise.all(unfinished) };
  };

  const ask = (path: string, mode = 'navigate') => send('fetch', { request: { url: ORIGIN + path, method: 'GET', mode } });

  return { caches, network, send, ask };
}

describe('the service worker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T07:12:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers a page from the network, unmarked, and keeps a copy with the time written on it', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValue(html('<p>today</p>'));

    const { answer } = worker.ask('/');
    const response = await answer!;

    expect(await response.text()).toBe('<p>today</p>');
    expect(savedCopyFrom(serverTiming(response))).toBeNull();
    const saved = worker.caches.saved('pages-v2', '/');
    expect(saved?.headers.get('X-Saved-At')).toBe('2026-12-05T07:12:00.000Z');
    expect(await saved?.text()).toBe('<p>today</p>');
  });

  it('answers from the saved copy when the network cannot be reached, and says when the copy was saved', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValueOnce(html('<p>today</p>'));
    await worker.ask('/').answer;

    vi.setSystemTime(new Date('2026-12-05T18:30:00.000Z'));
    worker.network.mockRejectedValue(new TypeError('Failed to fetch'));
    const response = await worker.ask('/').answer!;

    expect(await response.text()).toBe('<p>today</p>');
    expect(savedCopyFrom(serverTiming(response))).toEqual({ at: '2026-12-05T07:12:00.000Z', why: 'offline' });
  });

  it('keeps Server-Timing the server sent, and adds its mark after it', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValueOnce(new Response('<p>today</p>', { headers: { 'Server-Timing': 'cdn-cache;desc=HIT' } }));
    await worker.ask('/').answer;

    worker.network.mockRejectedValue(new TypeError('Failed to fetch'));
    const timing = serverTiming(await worker.ask('/').answer!);

    expect(timing[0]).toEqual({ name: 'cdn-cache', description: 'HIT' });
    expect(savedCopyFrom(timing)).toEqual({ at: '2026-12-05T07:12:00.000Z', why: 'offline' });
  });

  it('gives up on a slow network after 4 seconds, answers from the saved copy, and still saves the page when it arrives', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValueOnce(html('<p>yesterday</p>'));
    await worker.ask('/').answer;

    vi.setSystemTime(new Date('2026-12-06T07:30:00.000Z'));
    let arrive: (response: Response) => void = () => undefined;
    worker.network.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
    const { answer, finish } = worker.ask('/');
    let answered: Response | undefined;
    void answer!.then((response) => (answered = response));

    await vi.advanceTimersByTimeAsync(3999);
    expect(answered).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await answered!.text()).toBe('<p>yesterday</p>');
    expect(savedCopyFrom(serverTiming(answered!))).toEqual({ at: '2026-12-05T07:12:00.000Z', why: 'slow' });

    arrive(html('<p>today</p>'));
    await finish();
    const saved = worker.caches.saved('pages-v2', '/');
    expect(await saved?.text()).toBe('<p>today</p>');
    expect(saved?.headers.get('X-Saved-At')).toBe('2026-12-06T07:30:04.000Z');
  });

  it('answers once only: a network that fails after the 4 seconds changes nothing', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValueOnce(html('<p>yesterday</p>'));
    await worker.ask('/').answer;

    let fail: (reason: Error) => void = () => undefined;
    worker.network.mockReturnValueOnce(new Promise((_resolve, reject) => (fail = reject)));
    const { answer, finish } = worker.ask('/');
    await vi.advanceTimersByTimeAsync(4000);
    const response = await answer!;
    fail(new TypeError('Failed to fetch'));
    await finish();

    expect(savedCopyFrom(serverTiming(response))?.why).toBe('slow');
    expect(await response.text()).toBe('<p>yesterday</p>');
  });

  it('answers with the fresh page, and no timer left running, when the network is quick', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValueOnce(html('<p>yesterday</p>'));
    await worker.ask('/').answer;

    worker.network.mockResolvedValueOnce(html('<p>today</p>'));
    const response = await worker.ask('/').answer!;

    expect(await response.text()).toBe('<p>today</p>');
    expect(savedCopyFrom(serverTiming(response))).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows its own "No connection" page for a page that was never saved', async () => {
    const worker = startWorker();
    worker.network.mockRejectedValue(new TypeError('Failed to fetch'));

    const response = await worker.ask('/e/2026-12-03').answer!;

    expect(response.status).toBe(503);
    expect(await response.text()).toContain('No connection');
  });

  it('never answers the request for the newest edition, so a saved answer can never stand in for the network', () => {
    const worker = startWorker();

    expect(worker.ask('/latest.json', 'cors').answer).toBeUndefined();
    expect(worker.ask('/latest.json', 'navigate').answer).toBeUndefined();
    expect(worker.network).not.toHaveBeenCalled();
  });

  it('leaves the app’s in-page navigation data and other sites to the network', () => {
    const worker = startWorker();

    expect(worker.ask('/archive?_rsc=abc', 'cors').answer).toBeUndefined();
    expect(worker.send('fetch', { request: { url: 'https://elsewhere.example/', method: 'GET', mode: 'navigate' } }).answer).toBeUndefined();
    expect(worker.send('fetch', { request: { url: `${ORIGIN}/`, method: 'POST', mode: 'navigate' } }).answer).toBeUndefined();
  });

  it('answers built files from its cache once it has them', async () => {
    const worker = startWorker();
    worker.network.mockResolvedValue(new Response('console.log(1)'));

    await worker.ask('/_next/static/chunks/app.js', 'no-cors').answer;
    const again = await worker.ask('/_next/static/chunks/app.js', 'no-cors').answer!;

    expect(await again.text()).toBe('console.log(1)');
    expect(worker.network).toHaveBeenCalledTimes(1);
  });

  it('saves the pages the app names, with the files they load, but never the newest edition’s date', async () => {
    const worker = startWorker();
    worker.network.mockImplementation(async (asked) => {
      // The worker names built files by path alone, which the browser reads against the worker's own address.
      const { pathname } = new URL(typeof asked === 'string' ? asked : asked.url, ORIGIN);
      return pathname.startsWith('/_next/') ? new Response('built') : html('<script src="/_next/static/chunks/app.js"></script>');
    });

    await worker.send('message', { data: { type: 'save-for-offline', pages: ['/', '/latest.json', '/archive'] } }).finish();

    expect(worker.caches.saved('pages-v2', '/')?.headers.get('X-Saved-At')).toBe('2026-12-05T07:12:00.000Z');
    expect(worker.caches.saved('pages-v2', '/archive')).toBeDefined();
    expect(worker.caches.saved('pages-v2', '/latest.json')).toBeUndefined();
    expect(worker.caches.saved('files-v2', '/_next/static/chunks/app.js')).toBeDefined();
  });

  it('removes what earlier versions saved when it takes over', async () => {
    const worker = startWorker();
    await worker.caches.open('pages-v1');
    await worker.caches.open('files-v1');
    await worker.caches.open('pages-v2');

    await worker.send('activate', {}).finish();

    expect(await worker.caches.keys()).toEqual(['pages-v2']);
  });
});
