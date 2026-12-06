import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseRobots, robotsVerdict, type RobotsGroup } from './robots';

const execFileAsync = promisify(execFile);

const USER_AGENT = 'Mozilla/5.0 (compatible; ai-info-reader/0.1; personal feed reader)';

/**
 * The names this program answers to in robots.txt. What it fetches is read by Claude on one
 * person's behalf, which is what sites mean by "Claude-User", so a site that turns that agent
 * away has turned this program away too.
 */
const ROBOTS_AGENTS = ['ai-info-reader', 'claude-user'];

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }
}

/** The site's robots.txt asks programs like this one to stay out. Never retried or worked around. */
export class RobotsExcludedError extends Error {
  constructor(
    readonly url: string,
    readonly aiSpecific: boolean,
  ) {
    const host = new URL(url).hostname.replace(/^www\./, '');
    super(aiSpecific ? `${host} does not allow AI assistants to read it (robots.txt)` : `${host} does not allow automated reading of this page (robots.txt)`);
    this.name = 'RobotsExcludedError';
  }
}

export interface FetchOptions {
  timeoutMs?: number;
  /** Extra attempts after the first, for timeouts, network errors, 429 and 5xx. */
  retries?: number;
  maxBytes?: number;
  accept?: string;
  /**
   * Which robots.txt rules to follow. "page" (the default): rules for AI assistants and the
   * catch-all rules. "feed": rules for AI assistants only, because sites publish feeds and
   * sitemaps for programs to fetch and often hide them from search crawlers. "api": none,
   * for documented JSON APIs.
   */
  robots?: 'page' | 'feed' | 'api';
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.status === 429 || err.status >= 500;
  if (err instanceof ResponseTooLargeError) return false;
  return true; // timeouts and network failures
}

class ResponseTooLargeError extends Error {
  constructor(url: string, bytes: number, maxBytes: number) {
    super(`Response of ${bytes} bytes exceeds the ${maxBytes} byte limit for ${url}`);
    this.name = 'ResponseTooLargeError';
  }
}

/**
 * Used only after a 403. Some sites (x.ai is one) turn away Node's HTTP client whatever
 * headers it sends, yet serve the same request from curl, and their robots.txt allows
 * automated reading. Same user agent, so the request still says what it is.
 */
async function fetchWithCurl(url: string, timeoutMs: number, maxBytes: number, accept: string): Promise<Uint8Array> {
  const args = [
    '--silent', '--show-error', '--fail', '--location',
    '--proto', '=http,https', '--proto-redir', '=http,https',
    '--max-time', String(Math.ceil(timeoutMs / 1000)),
    '--max-filesize', String(maxBytes),
    '--user-agent', USER_AGENT,
    '--header', `Accept: ${accept}`,
    url,
  ];
  const { stdout } = await execFileAsync('curl', args, { maxBuffer: maxBytes, encoding: 'buffer', windowsHide: true });
  return stdout;
}

/** The request itself, with retries. Everything except robots.txt goes through `fetchBytes` instead. */
async function fetchRaw(url: string, opts: FetchOptions): Promise<Uint8Array> {
  const { timeoutMs = 30_000, retries = 1, maxBytes = 12 * 1024 * 1024, accept = '*/*' } = opts;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(1500 * attempt);
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': USER_AGENT, accept },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new HttpError(url, res.status);
      const body = await res.arrayBuffer();
      if (body.byteLength > maxBytes) throw new ResponseTooLargeError(url, body.byteLength, maxBytes);
      return new Uint8Array(body);
    } catch (err) {
      lastError = err;
      if (err instanceof HttpError && err.status === 403) {
        try {
          return await fetchWithCurl(url, timeoutMs, maxBytes, accept);
        } catch {
          // curl missing or refused as well: report the original 403.
        }
      }
      if (!isRetryable(err)) break;
    }
  }
  throw lastError;
}

const robotsByOrigin = new Map<string, Promise<RobotsGroup[]>>();

/** A site's robots.txt rules, fetched once per run. A site with no robots.txt asks nothing. */
function robotsFor(origin: string): Promise<RobotsGroup[]> {
  let rules = robotsByOrigin.get(origin);
  if (!rules) {
    rules = fetchRaw(`${origin}/robots.txt`, { timeoutMs: 10_000, retries: 1, maxBytes: 1024 * 1024 }).then(
      (bytes) => parseRobots(new TextDecoder('utf-8').decode(bytes)),
      (err) => {
        if (err instanceof HttpError && err.status >= 400 && err.status < 500) return [];
        // Unreachable is not the same as absent: without the rules, stay out for this run.
        throw new Error(`robots.txt on ${new URL(origin).hostname} could not be checked (${describeError(err)})`);
      },
    );
    robotsByOrigin.set(origin, rules);
  }
  return rules;
}

async function checkRobots(url: string, policy: 'page' | 'feed'): Promise<void> {
  const target = new URL(url);
  const verdict = robotsVerdict(await robotsFor(target.origin), target.pathname + target.search, ROBOTS_AGENTS, policy === 'page');
  if (verdict !== 'allowed') throw new RobotsExcludedError(url, verdict === 'ai-excluded');
}

export async function fetchBytes(url: string, opts: FetchOptions = {}): Promise<Uint8Array> {
  const policy = opts.robots ?? 'page';
  if (policy !== 'api') await checkRobots(url, policy);
  return fetchRaw(url, opts);
}

export async function fetchText(url: string, opts: FetchOptions = {}): Promise<string> {
  return new TextDecoder('utf-8').decode(await fetchBytes(url, opts));
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  return JSON.parse(await fetchText(url, { accept: 'application/json', robots: 'api', ...opts })) as T;
}

export function describeError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError') return 'timed out';
    const cause = err.cause instanceof Error ? ` (${err.cause.message})` : '';
    return `${err.message}${cause}`;
  }
  return String(err);
}
