import * as cheerio from 'cheerio';

const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

const BLOCK_BOUNDARY = /<\/(?:p|div|li|ul|ol|h[1-6]|tr|td|blockquote|section|article|figcaption)>|<br\s*\/?>/gi;
const LOOKS_LIKE_MARKUP = /<[a-z!/]|&(?:[a-z]+|#\d+|#x[0-9a-f]+);/i;

export function htmlToText(html: string): string {
  if (!html) return '';
  // Keep words in adjacent blocks from running together once the tags are gone.
  const $ = cheerio.load(html.replace(BLOCK_BOUNDARY, ' $&'));
  $('script, style, noscript').remove();
  return collapse($.root().text());
}

/**
 * Plain text from a value that may be text, HTML, or HTML that was escaped more than once
 * (common in feeds: a title like "R&amp;amp;D" has to be decoded twice).
 */
export function plainText(input: unknown): string {
  let s = typeof input === 'string' ? input : input == null ? '' : String(input);
  for (let pass = 0; pass < 3 && LOOKS_LIKE_MARKUP.test(s); pass++) s = htmlToText(s);
  return collapse(s);
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * Parses feed and metadata dates. A date with no time of day ("2026-12-04", or midnight UTC
 * to the millisecond, which is how date-only values usually arrive) means "some time that day",
 * so it is placed at midday; otherwise a 24-hour window would drop most of that day's items.
 */
export function parseDate(value: unknown): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00Z` : raw);
  if (Number.isNaN(date.getTime())) return null;
  const isDateOnly =
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0;
  if (isDateOnly) date.setUTCHours(12);
  return date;
}
