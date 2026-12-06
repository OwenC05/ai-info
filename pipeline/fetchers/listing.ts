import * as cheerio from 'cheerio';
import { fetchText } from '../lib/http';
import { mapLimit } from '../lib/pool';
import { parseDate, plainText } from '../lib/text';
import { cleanUrl } from '../lib/url';
import type { FetchContext, FetchResult, RawItem } from '../types';

/** Guards against a redesigned listing page suddenly exposing hundreds of "new" links. */
const MAX_NEW_PAGES_PER_RUN = 15;
const PRINTED_DATE = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.? \d{1,2},? \d{4}\b/;

export interface ListedArticle {
  url: string;
  dateHint: Date | null;
  label: string;
}

export function findListedArticles(html: string, listingUrl: string, pathPrefix: string): ListedArticle[] {
  // Some sites (Meta) ship part of the page inside HTML comments and reveal it with script.
  const $ = cheerio.load(html.replace(/<!--|-->/g, ''));
  const listingHost = new URL(listingUrl).hostname;

  const articleUrl = (href: string | undefined): string | null => {
    const url = cleanUrl(href ?? '', listingUrl);
    if (!url) return null;
    const { hostname, pathname } = new URL(url);
    if (hostname !== listingHost || !pathname.startsWith(pathPrefix)) return null;
    const slug = pathname.slice(pathPrefix.length).replace(/\/$/, '');
    return slug.length > 0 && !slug.includes('/') ? url : null;
  };

  const articles = new Map<string, ListedArticle>();
  for (const el of $('a[href]').toArray()) {
    const anchor = $(el);
    const url = articleUrl(anchor.attr('href'));
    if (!url) continue;

    let dateHint = parseDate(anchor.find('time[datetime]').first().attr('datetime'));
    // No <time> element: look for a printed date in the card around the link, widening one
    // level at a time and stopping once the container also holds a different article.
    for (let card = anchor.parent(), depth = 0; !dateHint && depth < 4 && card.length; card = card.parent(), depth++) {
      const holdsAnotherArticle = card
        .find('a[href]')
        .toArray()
        .some((other) => {
          const otherUrl = articleUrl($(other).attr('href'));
          return otherUrl !== null && otherUrl !== url;
        });
      if (holdsAnotherArticle) break;
      const printed = card.text().match(PRINTED_DATE)?.[0];
      if (printed) dateHint = parseDate(`${printed} UTC`);
    }

    const label = plainText(anchor.attr('aria-label')?.replace(/^Read\s+/i, '') || anchor.text());
    const known = articles.get(url);
    if (!known) {
      articles.set(url, { url, dateHint, label });
    } else {
      // The same post is often linked several times (image, kicker, headline); keep the richest.
      known.dateHint ??= dateHint;
      if (label.length > known.label.length) known.label = label;
    }
  }
  return [...articles.values()];
}

/**
 * For sites with no feed: reads a listing page for article links, then each article's own
 * metadata. A page with no date anywhere can only be recognised as new by not having been
 * seen on an earlier run, so the first run records such pages and reports none of them.
 */
export async function fetchListing(spec: { url: string; pathPrefix: string }, ctx: FetchContext): Promise<FetchResult> {
  const listed = findListedArticles(await fetchText(spec.url), spec.url, spec.pathPrefix);
  if (listed.length === 0) throw new Error('No article links found; the page layout may have changed');

  const hasBaseline = ctx.pageMeta.hasAnyWithPrefix(`${new URL(spec.url).origin}${spec.pathPrefix}`);
  const candidates = listed.filter((article) => !article.dateHint || article.dateHint >= ctx.matchSince);
  const unseen = candidates.filter((article) => !ctx.pageMeta.get(article.url));
  const fetchable = new Set((hasBaseline ? unseen.slice(0, MAX_NEW_PAGES_PER_RUN) : unseen).map((a) => a.url));

  let failed = 0;
  const fetched = await mapLimit(candidates, 4, async (article): Promise<RawItem | null> => {
    const seenBefore = Boolean(ctx.pageMeta.get(article.url));
    if (!seenBefore && !fetchable.has(article.url)) return null;

    let meta;
    try {
      meta = await ctx.pageMeta.getOrFetch(article.url);
    } catch {
      failed++;
      return null;
    }

    const title = meta.title ?? article.label;
    const publishedAt = parseDate(meta.publishedAt) ?? article.dateHint;
    const isNewlyListed = !seenBefore && hasBaseline;
    if (!title || (!publishedAt && !isNewlyListed)) return null;
    return { url: article.url, title, publishedAt, firstSeenThisRun: !publishedAt && isNewlyListed };
  });

  const undatedRecorded = unseen.filter((article) => !article.dateHint).length;
  const notes = [
    !hasBaseline && undatedRecorded ? `first run: recorded ${undatedRecorded} undated pages` : '',
    failed ? `${failed} pages failed` : '',
  ].filter(Boolean);
  return {
    items: fetched
      .filter((item) => item !== null)
      .map((item) => ({ ...item, snippet: ctx.pageMeta.describe(item.url) ?? '' })),
    mentions: [],
    note: notes.join('; ') || undefined,
  };
}
