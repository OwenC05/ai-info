import { createHash } from 'node:crypto';

const TRACKING_PARAMS = new Set([
  'ref',
  'ref_src',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'trk',
  'reflink',
  // Substack share/referral parameters
  'r',
  'publication_id',
  'post_id',
  'isFreemail',
  'triedRedirect',
  'showWelcomeOnShare',
]);

/** A usable link: absolute, https, no fragment, tracking parameters removed. Null if not a web URL. */
export function cleanUrl(raw: string, base?: string): string | null {
  let u: URL;
  try {
    // Some newsletters escape their links twice, leaving a literal "&amp;" between parameters.
    u = new URL(raw.trim().replace(/&amp;/g, '&'), base);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  u.protocol = 'https:';
  u.hash = '';
  for (const key of [...u.searchParams.keys()]) {
    if (key.toLowerCase().startsWith('utm_') || TRACKING_PARAMS.has(key)) u.searchParams.delete(key);
  }
  return u.toString();
}

export function hostOf(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '');
}

function arxivId(host: string, path: string): string | null {
  const isPaperHost =
    host === 'arxiv.org' ||
    host === 'export.arxiv.org' ||
    host === 'alphaxiv.org' ||
    (host === 'huggingface.co' && path.startsWith('/papers/'));
  if (!isPaperHost) return null;
  const match = path.match(/^\/(?:abs|pdf|html|papers|overview)\/(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?$/);
  return match?.[1] ?? null;
}

/**
 * Identity of the page a URL points at, for matching the same story across sources.
 * More aggressive than cleanUrl (drops www and trailing slashes, folds the various
 * arXiv mirrors into one), so it is for comparison only, never for linking.
 */
export function urlKey(url: string): string {
  const u = new URL(url);
  let host = u.hostname.replace(/^www\./, '');
  if (host === 'twitter.com') host = 'x.com';
  const path = u.pathname.replace(/\/+$/, '');

  const paper = arxivId(host, path);
  if (paper) return `arxiv.org/abs/${paper}`;

  const params = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${params.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
  return `${host}${path}${query}`;
}

export function itemId(key: string): string {
  return createHash('sha1').update(key).digest('hex').slice(0, 12);
}
