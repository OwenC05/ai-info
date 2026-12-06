import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { fetchText, type FetchOptions } from './http';
import { parseDate, plainText } from './text';

export interface PageMeta {
  title: string | null;
  description: string | null;
  publishedAt: string | null;
}

function jsonLdPublished($: cheerio.CheerioAPI): string | null {
  for (const el of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data: unknown = JSON.parse($(el).text());
      const graph = (data as { '@graph'?: unknown })?.['@graph'];
      const nodes = Array.isArray(data) ? data : Array.isArray(graph) ? graph : [data];
      for (const node of nodes) {
        const published = (node as { datePublished?: unknown } | null)?.datePublished;
        if (typeof published === 'string' && published) return published;
      }
    } catch {
      // Malformed JSON-LD is common and not worth failing a page over.
    }
  }
  return null;
}

/** Title, description and publication date from an article page's own metadata. */
export function extractPageMeta(html: string): PageMeta {
  const $ = cheerio.load(html);
  const content = (selector: string) => $(selector).first().attr('content')?.trim() || null;

  const docTitle = plainText($('title').first().text()).split(/\s[|\\]\s/)[0] || null;
  const title = content('meta[property="og:title"]') ?? content('meta[name="twitter:title"]') ?? docTitle;
  const description = content('meta[property="og:description"]') ?? content('meta[name="description"]');
  const published =
    content('meta[property="article:published_time"]') ??
    jsonLdPublished($) ??
    $('time[datetime]').first().attr('datetime') ??
    null;

  return {
    title: title ? plainText(title) : null,
    description: description ? plainText(description) : null,
    publishedAt: parseDate(published)?.toISOString() ?? null,
  };
}

interface CacheEntry extends PageMeta {
  fetchedAt: string;
}

/**
 * Remembers the metadata of article pages across runs. Besides saving requests, an entry
 * doubles as "we have seen this URL before", which is how undated pages are told apart
 * from new ones.
 */
export class PageMetaCache {
  private entries: Record<string, CacheEntry> = {};
  private dirty = false;

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      this.entries = JSON.parse(await readFile(this.file, 'utf8')) as Record<string, CacheEntry>;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  get(url: string): PageMeta | undefined {
    return this.entries[url];
  }

  /**
   * A cached page's description, unless another page on the same site has the identical
   * text: then it is the site's default tagline, not a summary of this page.
   */
  describe(url: string): string | null {
    const description = this.entries[url]?.description;
    if (!description) return null;
    const host = new URL(url).hostname;
    const isSiteDefault = Object.entries(this.entries).some(
      ([other, entry]) => other !== url && entry.description === description && new URL(other).hostname === host,
    );
    return isSiteDefault ? null : description;
  }

  hasAnyWithPrefix(prefix: string): boolean {
    return Object.keys(this.entries).some((url) => url.startsWith(prefix));
  }

  async getOrFetch(url: string, fetchOptions?: FetchOptions): Promise<PageMeta> {
    const cached = this.entries[url];
    if (cached) return cached;
    const meta = extractPageMeta(await fetchText(url, fetchOptions));
    this.entries[url] = { ...meta, fetchedAt: new Date().toISOString() };
    this.dirty = true;
    return meta;
  }

  async save(): Promise<void> {
    if (!this.dirty) return;
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(this.entries, null, 2));
    this.dirty = false;
  }
}
