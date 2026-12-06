import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Edition } from './edition';
import { urlKey } from './lib/url';
import type { Item } from './types';

/**
 * How many days of published editions today's edition is checked against. The collector can bring
 * back a story up to eight and a half days old when a newsletter has only now linked to it (the
 * window plus LOOKBACK_DAYS in ingest.ts), so nine days cover everything it can return.
 */
export const REMEMBERED_DAYS = 9;

/** A story or deep dive that an earlier edition gave the reader. */
export interface CoveredStory {
  /** The date of the edition it ran in, as YYYY-MM-DD. */
  date: string;
  headline: string;
  deepDive: boolean;
  /** The pages it was written from, as `urlKey` identities. */
  pages: string[];
}

const EDITION_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;
const DAY_MS = 86_400_000;

/** The date this many days before a YYYY-MM-DD date, in the same form. */
function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
}

function pageKey(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    return urlKey(url);
  } catch {
    return null;
  }
}

function pagesOf(links: unknown): string[] {
  if (!Array.isArray(links)) return [];
  return links.map((link: { url?: unknown } | null) => pageKey(link?.url)).filter((key) => key !== null);
}

function storiesOf(date: string, edition: Partial<Edition>): CoveredStory[] {
  const covered: CoveredStory[] = [];
  for (const story of Array.isArray(edition.stories) ? edition.stories : []) {
    if (typeof story?.headline === 'string') covered.push({ date, headline: story.headline, deepDive: false, pages: pagesOf(story.sources) });
  }
  const dive = edition.deepDive;
  if (typeof dive?.title === 'string') covered.push({ date, headline: dive.title, deepDive: true, pages: pagesOf(dive.sources) });
  return covered;
}

/**
 * What the published editions of the last few days gave the reader, newest edition first.
 *
 * `today` is the date of the edition being written. An edition already published under that date
 * is the one being replaced, so it does not count. A file that cannot be read as an edition is
 * passed over: a damaged file should cost a day of memory, not the day's edition.
 */
export async function loadCovered(dir: string, today: string, days = REMEMBERED_DAYS): Promise<CoveredStory[]> {
  let files: string[];
  try {
    files = await readdir(dir);
  } catch {
    return [];
  }

  const earliest = daysBefore(today, days);
  const dates = files
    .map((file) => EDITION_FILE.exec(file)?.[1])
    .filter((date): date is string => date !== undefined && date < today && date >= earliest)
    .sort()
    .reverse();

  const covered: CoveredStory[] = [];
  for (const date of dates) {
    try {
      const edition = JSON.parse(await readFile(path.join(dir, `${date}.json`), 'utf8')) as Partial<Edition> | null;
      if (edition !== null && typeof edition === 'object') covered.push(...storiesOf(date, edition));
    } catch {
      // Passed over, for the reason given above.
    }
  }
  return covered;
}

/** Splits the candidates into those still new to the reader and those an earlier edition was written from. */
export function dropCovered(items: Item[], covered: CoveredStory[]): { fresh: Item[]; dropped: Item[] } {
  const pages = new Set(covered.flatMap((story) => story.pages));
  const fresh: Item[] = [];
  const dropped: Item[] = [];
  for (const item of items) {
    const key = pageKey(item.url);
    (key !== null && pages.has(key) ? dropped : fresh).push(item);
  }
  return { fresh, dropped };
}

const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/** The earlier stories as the model sees them: one edition to a block, in the order given. */
export function renderCovered(covered: CoveredStory[]): string {
  const byDate = new Map<string, string[]>();
  for (const story of covered) {
    const lines = byDate.get(story.date) ?? [];
    lines.push(`- ${story.deepDive ? 'Deep dive: ' : ''}${story.headline}`);
    byDate.set(story.date, lines);
  }
  return [...byDate.entries()].map(([date, lines]) => [`Edition of ${longDate(date)}`, ...lines].join('\n')).join('\n\n');
}
