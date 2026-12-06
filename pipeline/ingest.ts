import path from 'node:path';
import { fetchAnthropic } from './fetchers/anthropic';
import { fetchFeed } from './fetchers/feed';
import { fetchHackerNews } from './fetchers/hacker-news';
import { fetchHfDailyPapers } from './fetchers/hf-papers';
import { fetchListing } from './fetchers/listing';
import { fetchTldr } from './fetchers/tldr';
import { describeError } from './lib/http';
import { PageMetaCache } from './lib/page-meta';
import { mapLimit } from './lib/pool';
import { truncate } from './lib/text';
import { cleanUrl, hostOf, itemId, urlKey } from './lib/url';
import { SOURCES } from './sources';
import type { FetchContext, FetchResult, Item, Mention, RawItem, Signals, Source, SourceKind } from './types';

/** How far before the window older stories are still collected, so newsletter links can find them. */
const LOOKBACK_DAYS = 7;
/** Papers nothing else points to are kept only if they are among the day's most upvoted. */
const MAX_UNCORROBORATED_PAPERS = 30;
const THIN_SNIPPET_CHARS = 60;
const MAX_SNIPPET_LOOKUPS = 40;
const SNIPPET_MAX = 500;

/** When two sources report the same URL, the one closer to the primary record describes it. */
const KIND_RANK: Record<SourceKind, number> = {
  lab: 0,
  research: 1,
  papers: 2,
  analysis: 3,
  news: 4,
  community: 5,
  digest: 6,
};

export interface SourceHealth {
  id: string;
  name: string;
  ok: boolean;
  /** Items published inside the window. */
  items: number;
  /** Story links extracted from newsletter issues. */
  mentions: number;
  ms: number;
  error?: string;
  note?: string;
}

export interface IngestResult {
  generatedAt: string;
  since: string;
  hours: number;
  sources: SourceHealth[];
  stats: {
    papersDropped: number;
    snippetsFilled: number;
    snippetLookupsFailed: number;
  };
  items: Item[];
}

export interface SourceResult {
  source: Source;
  result: FetchResult;
}

function fetchSource(source: Source, ctx: FetchContext): Promise<FetchResult> {
  const spec = source.fetcher;
  switch (spec.type) {
    case 'feed':
      return fetchFeed(spec, ctx);
    case 'tldr':
      return fetchTldr(spec, ctx);
    case 'hf-daily-papers':
      return fetchHfDailyPapers(ctx);
    case 'hacker-news':
      return fetchHackerNews(spec, ctx);
    case 'anthropic-sitemap':
      return fetchAnthropic(ctx);
    case 'listing':
      return fetchListing(spec, ctx);
  }
}

const isInWindow = (raw: RawItem, since: Date) =>
  raw.firstSeenThisRun === true || (raw.publishedAt !== null && raw.publishedAt >= since);

function mergeSignals(current: Signals, incoming: Signals | undefined): Signals {
  if (!incoming) return current;
  const merged = { ...current, ...incoming };
  // The same link can be submitted to Hacker News more than once; keep the bigger discussion.
  if ((current.hnPoints ?? -1) > (incoming.hnPoints ?? -1)) {
    merged.hnPoints = current.hnPoints;
    merged.hnComments = current.hnComments;
    merged.hnUrl = current.hnUrl;
  }
  return merged;
}

/**
 * Collapses everything that points at the same page into one candidate: the most primary
 * source describes it, and other sources and newsletter links become signals on it. Stories
 * that only a newsletter linked to become candidates in their own right. A story published
 * before the window is kept only if something inside the window points at it.
 */
export function mergeResults(fetched: SourceResult[], since: Date): Item[] {
  const byKey = new Map<string, Item>();
  const current = new Set<string>();

  for (const { source, result } of fetched) {
    for (const raw of result.items) {
      const url = cleanUrl(raw.url);
      if (!url || !raw.title) continue;
      const inWindow = isInWindow(raw, since);
      if (!inWindow && raw.publishedAt === null) continue;

      const key = urlKey(url);
      if (inWindow) current.add(key);

      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          id: itemId(key),
          url,
          title: raw.title,
          sourceId: source.id,
          sourceName: source.name,
          kind: source.kind,
          publishedAt: raw.publishedAt?.toISOString() ?? null,
          snippet: raw.snippet ?? '',
          authors: raw.authors ?? [],
          signals: { ...raw.signals },
          alsoSeenIn: [],
          mentions: [],
        });
        continue;
      }

      existing.signals = mergeSignals(existing.signals, raw.signals);
      if (existing.sourceId === source.id) continue;

      if (KIND_RANK[source.kind] < KIND_RANK[existing.kind]) {
        if (!existing.alsoSeenIn.includes(existing.sourceName)) existing.alsoSeenIn.push(existing.sourceName);
        existing.url = url;
        existing.title = raw.title;
        existing.sourceId = source.id;
        existing.sourceName = source.name;
        existing.kind = source.kind;
        existing.publishedAt = raw.publishedAt?.toISOString() ?? existing.publishedAt;
        existing.snippet = raw.snippet || existing.snippet;
        existing.authors = raw.authors?.length ? raw.authors : existing.authors;
      } else {
        if (!existing.alsoSeenIn.includes(source.name)) existing.alsoSeenIn.push(source.name);
        existing.snippet ||= raw.snippet ?? '';
      }
    }
  }

  for (const { source, result } of fetched) {
    for (const raw of result.mentions) {
      const url = cleanUrl(raw.url);
      if (!url || !raw.title) continue;
      if (raw.issueDate !== null && raw.issueDate < since) continue;

      const key = urlKey(url);
      if (raw.corroborateOnly && !byKey.has(key)) continue;
      current.add(key);
      const mention: Mention = {
        sourceId: source.id,
        sourceName: source.name,
        issueUrl: raw.issueUrl,
        issueDate: raw.issueDate?.toISOString() ?? null,
        title: raw.title,
        blurb: raw.blurb,
      };
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.mentions.some((m) => m.sourceId === source.id)) existing.mentions.push(mention);
        continue;
      }
      byKey.set(key, {
        id: itemId(key),
        url,
        title: raw.title,
        sourceId: source.id,
        sourceName: `via ${source.name}`,
        kind: 'digest',
        publishedAt: mention.issueDate,
        snippet: raw.blurb,
        authors: [],
        signals: {},
        alsoSeenIn: [],
        mentions: [mention],
      });
    }
  }

  return [...byKey.entries()]
    .filter(([key]) => current.has(key))
    .map(([, item]) => item)
    .sort(
      (a, b) =>
        KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
        b.mentions.length - a.mentions.length ||
        (b.signals.hfUpvotes ?? 0) - (a.signals.hfUpvotes ?? 0) ||
        (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''),
    );
}

/**
 * The daily paper list has a long tail with few or no upvotes. Keeps the most upvoted, plus
 * any paper that a newsletter, another source or Hacker News also pointed at.
 */
export function capPapers(items: Item[], max: number): { items: Item[]; dropped: number } {
  const isCorroborated = (item: Item) =>
    item.mentions.length > 0 || item.alsoSeenIn.length > 0 || item.signals.hnPoints !== undefined;
  const ranked = items
    .filter((item) => item.kind === 'papers' && !isCorroborated(item))
    .sort((a, b) => (b.signals.hfUpvotes ?? 0) - (a.signals.hfUpvotes ?? 0));
  const cut = new Set(ranked.slice(max).map((item) => item.id));
  return { items: items.filter((item) => !cut.has(item.id)), dropped: cut.size };
}

function hasReadablePage(url: string): boolean {
  const host = hostOf(url);
  return !/\.pdf$/i.test(new URL(url).pathname) && host !== 'news.ycombinator.com' && host !== 'x.com';
}

/**
 * Some feeds carry no description (and Hacker News never does), which leaves triage with a
 * bare title. Fills those in from the page's own description where it has one.
 */
async function fillThinSnippets(items: Item[], pageMeta: PageMetaCache): Promise<{ filled: number; failed: number }> {
  const targets = items
    .filter((item) => item.kind !== 'papers' && item.kind !== 'digest')
    .filter((item) => item.snippet.length < THIN_SNIPPET_CHARS && hasReadablePage(item.url))
    .slice(0, MAX_SNIPPET_LOOKUPS);

  let failed = 0;
  await mapLimit(targets, 6, async (item) => {
    try {
      await pageMeta.getOrFetch(item.url, { timeoutMs: 12_000, retries: 0 });
    } catch {
      failed++;
    }
  });

  // Read the descriptions only once every page is in, so a site-wide tagline is recognised
  // whichever of its pages was fetched first.
  let filled = 0;
  for (const item of targets) {
    const description = pageMeta.describe(item.url);
    if (description && description.length > item.snippet.length) {
      item.snippet = truncate(description, SNIPPET_MAX);
      filled++;
    }
  }
  return { filled, failed };
}

export interface IngestOptions {
  /** Length of the window an edition covers. Windows overlap from one day to the next; the edition step leaves out what earlier editions covered. */
  hours: number;
  dataDir: string;
  /** Restrict the run to these source ids. */
  only?: string[];
  now?: Date;
}

export async function runIngest(opts: IngestOptions): Promise<IngestResult> {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - opts.hours * 3_600_000);
  const matchSince = new Date(since.getTime() - LOOKBACK_DAYS * 24 * 3_600_000);

  const known = new Set(SOURCES.map((s) => s.id));
  const unknown = (opts.only ?? []).filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`Unknown source id(s): ${unknown.join(', ')}. Known: ${[...known].join(', ')}`);
  const sources = opts.only ? SOURCES.filter((s) => opts.only?.includes(s.id)) : SOURCES;

  const pageMeta = new PageMetaCache(path.join(opts.dataDir, 'cache', 'page-meta.json'));
  await pageMeta.load();
  const ctx: FetchContext = { now, since, matchSince, pageMeta };

  const outcomes = await mapLimit(sources, 8, async (source) => {
    const started = performance.now();
    const base = { id: source.id, name: source.name };
    try {
      const result = await fetchSource(source, ctx);
      const health: SourceHealth = {
        ...base,
        ok: true,
        items: result.items.filter((raw) => isInWindow(raw, since)).length,
        mentions: result.mentions.length,
        ms: Math.round(performance.now() - started),
        note: result.note,
      };
      return { health, fetched: { source, result } };
    } catch (err) {
      const health: SourceHealth = {
        ...base,
        ok: false,
        items: 0,
        mentions: 0,
        ms: Math.round(performance.now() - started),
        error: describeError(err),
      };
      return { health, fetched: null };
    }
  });

  const fetched = outcomes.map((o) => o.fetched).filter((f) => f !== null);
  const { items, dropped } = capPapers(mergeResults(fetched, since), MAX_UNCORROBORATED_PAPERS);
  const snippets = await fillThinSnippets(items, pageMeta);
  await pageMeta.save();

  return {
    generatedAt: now.toISOString(),
    since: since.toISOString(),
    hours: opts.hours,
    sources: outcomes.map((o) => o.health),
    stats: { papersDropped: dropped, snippetsFilled: snippets.filled, snippetLookupsFailed: snippets.failed },
    items,
  };
}
