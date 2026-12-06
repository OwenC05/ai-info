import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { extractPageMeta, PageMetaCache } from '../lib/page-meta';
import { htmlToText, parseDate, plainText, truncate } from '../lib/text';
import { cleanUrl, urlKey } from '../lib/url';

describe('cleanUrl', () => {
  it('drops tracking parameters and fragments but keeps meaningful ones', () => {
    expect(cleanUrl('http://Example.com/post?utm_source=tldrai&id=7&utm_medium=email#top')).toBe(
      'https://example.com/post?id=7',
    );
  });

  it('repairs links whose ampersands were escaped twice', () => {
    expect(cleanUrl('https://www.wsj.com/tech/ai/deepseek-7ba7c756?st=TREZ5G&amp;reflink=share&amp;utm_source=tldrai')).toBe(
      'https://www.wsj.com/tech/ai/deepseek-7ba7c756?st=TREZ5G',
    );
  });

  it('resolves relative links against a base', () => {
    expect(cleanUrl('/news/grok-5', 'https://x.ai/news')).toBe('https://x.ai/news/grok-5');
  });

  it('rejects things that are not web pages', () => {
    expect(cleanUrl('mailto:someone@example.com')).toBeNull();
    expect(cleanUrl('not a url')).toBeNull();
  });
});

describe('urlKey', () => {
  it('treats www, trailing slashes and parameter order as the same page', () => {
    expect(urlKey('https://www.example.com/a/?b=2&a=1')).toBe(urlKey('https://example.com/a?a=1&b=2'));
  });

  it('folds every way of linking to an arXiv paper into one key', () => {
    const key = 'arxiv.org/abs/2612.04936';
    expect(urlKey('https://arxiv.org/abs/2612.04936')).toBe(key);
    expect(urlKey('https://arxiv.org/abs/2612.04936v2')).toBe(key);
    expect(urlKey('https://arxiv.org/pdf/2612.04936v1.pdf')).toBe(key);
    expect(urlKey('https://huggingface.co/papers/2612.04936')).toBe(key);
    expect(urlKey('https://www.alphaxiv.org/abs/2612.04936')).toBe(key);
  });

  it('leaves other Hugging Face pages alone', () => {
    expect(urlKey('https://huggingface.co/blog/qwen4')).toBe('huggingface.co/blog/qwen4');
  });
});

describe('text helpers', () => {
  it('keeps words in adjacent blocks apart', () => {
    expect(htmlToText('<p>First</p><p>Second</p><ul><li>Third</li></ul>')).toBe('First Second Third');
  });

  it('decodes text that was escaped more than once', () => {
    expect(plainText('R&amp;amp;D spend &amp;lt;1%')).toBe('R&D spend <1%');
    expect(plainText('<![CDATA[plain]]>'.replace(/<!\[CDATA\[|\]\]>/g, ''))).toBe('plain');
  });

  it('leaves ordinary comparisons in prose untouched', () => {
    expect(plainText('accuracy at p < 0.05 and n > 30')).toBe('accuracy at p < 0.05 and n > 30');
  });

  it('truncates on a word boundary', () => {
    expect(truncate('one two three four five', 14)).toBe('one two three…');
    expect(truncate('short', 14)).toBe('short');
  });
});

describe('parseDate', () => {
  it('reads feed and ISO timestamps as given', () => {
    expect(parseDate('Fri, 04 Dec 2026 15:30:00 GMT')?.toISOString()).toBe('2026-12-04T15:30:00.000Z');
    expect(parseDate('2026-12-05T02:53:58.000Z')?.toISOString()).toBe('2026-12-05T02:53:58.000Z');
  });

  it('places date-only values at midday so they fall inside that day', () => {
    expect(parseDate('2026-12-04')?.toISOString()).toBe('2026-12-04T12:00:00.000Z');
    expect(parseDate('2026-12-03T00:00:00.000Z')?.toISOString()).toBe('2026-12-03T12:00:00.000Z');
    expect(parseDate('Fri, 04 Dec 2026 00:00:00 GMT')?.toISOString()).toBe('2026-12-04T12:00:00.000Z');
    expect(parseDate('July 9, 2026 UTC')?.toISOString()).toBe('2026-07-09T12:00:00.000Z');
  });

  it('returns null for missing or unparseable values', () => {
    expect(parseDate(undefined)).toBeNull();
    expect(parseDate('')).toBeNull();
    expect(parseDate('yesterday-ish')).toBeNull();
  });
});

describe('extractPageMeta', () => {
  it('prefers Open Graph and article metadata', () => {
    const meta = extractPageMeta(`<html><head>
      <title>Containing AI agents with honeytokens \\ Anthropic</title>
      <meta property="og:title" content="Containing AI agents with honeytokens"/>
      <meta name="description" content="We show how honeytokens can stop agents."/>
      <meta property="article:published_time" content="2026-12-03T00:00:00.000Z"/>
    </head><body></body></html>`);
    expect(meta).toEqual({
      title: 'Containing AI agents with honeytokens',
      description: 'We show how honeytokens can stop agents.',
      publishedAt: '2026-12-03T12:00:00.000Z',
    });
  });

  it('falls back to the document title and JSON-LD', () => {
    const meta = extractPageMeta(`<html><head>
      <title>Introducing Grok 4.7 | xAI</title>
      <script type="application/ld+json">{"@type":"Article","datePublished":"2026-09-21T09:30:00Z"}</script>
    </head><body></body></html>`);
    expect(meta.title).toBe('Introducing Grok 4.7');
    expect(meta.description).toBeNull();
    expect(meta.publishedAt).toBe('2026-09-21T09:30:00.000Z');
  });

  it('survives a page with no metadata at all', () => {
    expect(extractPageMeta('<html><body><p>hello</p></body></html>')).toEqual({
      title: null,
      description: null,
      publishedAt: null,
    });
  });
});

describe('PageMetaCache.describe', () => {
  it('ignores a description that other pages of the same site share', async () => {
    const tagline = 'We are on a journey to advance and democratize artificial intelligence.';
    const entry = (description: string) => ({ title: 'T', description, publishedAt: null, fetchedAt: '2026-12-05T00:00:00Z' });
    const file = path.join(await mkdtemp(path.join(os.tmpdir(), 'ai-info-test-')), 'page-meta.json');
    await writeFile(
      file,
      JSON.stringify({
        'https://huggingface.co/blog/a': entry(tagline),
        'https://huggingface.co/blog/b': entry(tagline),
        'https://huggingface.co/blog/c': entry('What post C is actually about.'),
        'https://other.example.com/x': entry(tagline),
      }),
    );
    const cache = new PageMetaCache(file);
    await cache.load();

    expect(cache.describe('https://huggingface.co/blog/a')).toBeNull();
    expect(cache.describe('https://huggingface.co/blog/c')).toBe('What post C is actually about.');
    expect(cache.describe('https://other.example.com/x')).toBe(tagline);
    expect(cache.describe('https://never-fetched.example.com/')).toBeNull();
  });

  it('starts empty when there is no cache file yet', async () => {
    const cache = new PageMetaCache(path.join(os.tmpdir(), 'ai-info-test-missing', 'page-meta.json'));
    await cache.load();
    expect(cache.get('https://example.com/')).toBeUndefined();
    expect(cache.hasAnyWithPrefix('https://example.com/')).toBe(false);
  });
});
