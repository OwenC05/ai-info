import type { PageMetaCache } from './lib/page-meta';

/** Ordered roughly by how close a source is to the primary record of an event. */
export type SourceKind = 'lab' | 'research' | 'papers' | 'analysis' | 'news' | 'community' | 'digest';

export interface Signals {
  hnPoints?: number;
  hnComments?: number;
  hnUrl?: string;
  hfUpvotes?: number;
  hfComments?: number;
}

/** A newsletter linking to a story: both a curation signal and a ready-made blurb. */
export interface Mention {
  sourceId: string;
  sourceName: string;
  issueUrl: string;
  issueDate: string | null;
  title: string;
  blurb: string;
}

/** One candidate story for an edition, after merging everything that points at the same URL. */
export interface Item {
  id: string;
  url: string;
  title: string;
  sourceId: string;
  sourceName: string;
  kind: SourceKind;
  publishedAt: string | null;
  snippet: string;
  authors: string[];
  signals: Signals;
  alsoSeenIn: string[];
  mentions: Mention[];
}

export interface RawItem {
  url: string;
  title: string;
  publishedAt: Date | null;
  snippet?: string;
  authors?: string[];
  signals?: Signals;
  /** Set by scrapers for a page that carries no date but was absent on the previous run. */
  firstSeenThisRun?: boolean;
}

export interface RawMention {
  url: string;
  title: string;
  blurb: string;
  issueUrl: string;
  issueDate: Date | null;
  /** Counts as a signal on a story another source reported, but never creates a candidate. */
  corroborateOnly?: boolean;
}

export interface FetchResult {
  items: RawItem[];
  mentions: RawMention[];
  /** Anything worth surfacing in the run summary, e.g. "3 pages failed". */
  note?: string;
}

export interface DigestOptions {
  /** Only extract links from entries whose title matches (for feeds that mix digests with essays). */
  titlePattern?: RegExp;
  /**
   * For roundups written as running prose, where links hang off passing words and make poor
   * headlines: use their links to confirm stories found elsewhere, not to add new ones.
   */
  corroborateOnly?: boolean;
}

export type FetcherSpec =
  | { type: 'feed'; url: string; digest?: DigestOptions }
  | { type: 'tldr'; feedUrl: string }
  | { type: 'hf-daily-papers' }
  | { type: 'hacker-news'; queries: string[]; minPoints: number }
  | { type: 'anthropic-sitemap' }
  /** A page listing articles at `<pathPrefix><slug>`; details come from each article's own metadata. */
  | { type: 'listing'; url: string; pathPrefix: string };

export interface Source {
  id: string;
  name: string;
  kind: SourceKind;
  fetcher: FetcherSpec;
}

export interface FetchContext {
  now: Date;
  /** Start of the window an edition covers. */
  since: Date;
  /**
   * Earlier than `since`. Newsletters usually link to stories a day or more after they were
   * published, so sources also return these older items; one is kept only if something in
   * the window (a newsletter link, a Hacker News thread) points at it.
   */
  matchSince: Date;
  pageMeta: PageMetaCache;
}
