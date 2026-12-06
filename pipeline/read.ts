import { extractText, getDocumentProxy } from 'unpdf';
import { clipText, extractArticleText } from './lib/article';
import { describeError, fetchBytes } from './lib/http';
import { mapLimit } from './lib/pool';
import { hostOf, urlKey } from './lib/url';
import type { StoryPick } from './triage';
import type { Item, Signals, SourceKind } from './types';

/** Below this, what was extracted is a cookie notice or a stub rather than an article. */
const MIN_READABLE_CHARS = 400;
/** Summaries shorter than this in total are a headline, not something to write a story from. */
const MIN_SUMMARY_CHARS = 200;

export interface ReadLimits {
  /** How many of a story's sources to fetch; the rest are passed on as summaries only. */
  sourcesToRead: number;
  /** Character limit for the first (best) source, and for each of the others. */
  firstChars: number;
  otherChars: number;
}

export const BRIEFING_LIMITS: ReadLimits = { sourcesToRead: 5, firstChars: 30_000, otherChars: 5_000 };
export const DEEP_DIVE_LIMITS: ReadLimits = { sourcesToRead: 3, firstChars: 90_000, otherChars: 8_000 };

export interface SourceMaterial {
  name: string;
  kind: SourceKind;
  url: string;
  title: string;
  publishedAt: string | null;
  /** The description that came with the feed entry or newsletter link. */
  summary: string;
  newsletters: { name: string; blurb: string }[];
  signals: Signals;
  /** The article text taken from the page, or null when it was not fetched or could not be read. */
  text: string | null;
  truncated: boolean;
  /** Why there is no text, when reading the page was attempted. */
  unreadable?: string;
}

export interface StoryMaterial {
  headline: string;
  reason: string;
  /** Best source first. */
  sources: SourceMaterial[];
}

/**
 * What to call the place a candidate lives. A page found through Hacker News or a newsletter
 * link is better named by its own site than by where the link was seen.
 */
export function sourceName(item: Item): string {
  const host = hostOf(item.url);
  const foundViaLink = item.kind === 'digest' || (item.kind === 'community' && host !== 'news.ycombinator.com');
  return foundViaLink ? host : item.sourceName;
}

/** arXiv publishes most recent papers as web pages too, which read far better than the PDF. */
function arxivId(url: string): string | null {
  return urlKey(url).match(/^arxiv\.org\/abs\/(.+)$/)?.[1] ?? null;
}

/** GitHub shows a PDF inside a viewer page; the file itself is served from another address. */
export function directFileUrl(url: string): string {
  const parsed = new URL(url);
  const blob = parsed.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+\.pdf)$/i);
  return parsed.hostname === 'github.com' && blob ? `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}` : url;
}

const isPdf = (bytes: Uint8Array) => bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // "%PDF"

async function pdfText(bytes: Uint8Array): Promise<string> {
  const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: false });
  return text
    .map((page) => page.trim())
    .filter(Boolean)
    .join('\n\n');
}

async function readPage(url: string): Promise<string> {
  const bytes = await fetchBytes(directFileUrl(url), { timeoutMs: 30_000, retries: 1 });
  const text = isPdf(bytes) ? await pdfText(bytes) : extractArticleText(new TextDecoder('utf-8').decode(bytes));
  if (text.length < MIN_READABLE_CHARS) throw new Error('no article text in the page (drawn by script, or behind a paywall)');
  return text;
}

async function readArticle(url: string): Promise<string> {
  const paper = arxivId(url);
  if (paper) {
    try {
      return await readPage(`https://arxiv.org/html/${paper}`);
    } catch {
      return readPage(`https://arxiv.org/abs/${paper}`); // the abstract page always exists
    }
  }
  return readPage(url);
}

function describeSource(item: Item): Omit<SourceMaterial, 'text' | 'truncated' | 'unreadable'> {
  return {
    name: sourceName(item),
    kind: item.kind,
    url: item.url,
    title: item.title,
    publishedAt: item.publishedAt,
    summary: item.snippet,
    newsletters: item.mentions
      .filter((mention) => mention.blurb && mention.blurb !== item.snippet)
      .map((mention) => ({ name: mention.sourceName, blurb: mention.blurb })),
    signals: item.signals,
  };
}

/** Fetches the full text behind a chosen story's best sources. Never throws: an unreadable page is recorded as such. */
export async function readStory(pick: StoryPick, limits: ReadLimits): Promise<StoryMaterial> {
  const sources = await mapLimit(pick.items, 3, async (item, index): Promise<SourceMaterial> => {
    const base = describeSource(item);
    if (index >= limits.sourcesToRead) return { ...base, text: null, truncated: false };
    try {
      const clipped = clipText(await readArticle(item.url), index === 0 ? limits.firstChars : limits.otherChars);
      return { ...base, ...clipped };
    } catch (err) {
      return { ...base, text: null, truncated: false, unreadable: describeError(err) };
    }
  });
  return { headline: pick.headline, reason: pick.reason, sources };
}

export function readStories(picks: StoryPick[], limits: ReadLimits): Promise<StoryMaterial[]> {
  return mapLimit(picks, 4, (pick) => readStory(pick, limits));
}

/** Whether there is enough here to write a story from: some page text, or failing that a real summary. */
export function isWritable(story: StoryMaterial): boolean {
  if (story.sources.some((source) => source.text !== null)) return true;
  const summaryChars = story.sources.reduce(
    (sum, source) => sum + source.summary.length + source.newsletters.reduce((n, mention) => n + mention.blurb.length, 0),
    0,
  );
  return summaryChars >= MIN_SUMMARY_CHARS;
}
