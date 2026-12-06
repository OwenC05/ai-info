import { fetchText } from '../lib/http';
import { parseDate, plainText, truncate } from '../lib/text';
import { cleanUrl } from '../lib/url';
import { asArray, isNode, parseXml, textOf, type XmlNode } from '../lib/xml';
import type { DigestOptions, FetchContext, FetchResult, RawItem, RawMention } from '../types';
import { extractMentions } from './digest-links';

export interface FeedEntry {
  title: string;
  url: string | null;
  publishedAt: Date | null;
  summaryHtml: string;
  contentHtml: string;
  authors: string[];
}

const SNIPPET_MAX = 500;

const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s);

/** Handles RSS `<link>text</link>` and Atom `<link rel="alternate" href="…"/>`, single or repeated. */
function linkHref(links: unknown): string {
  const candidates = asArray(links);
  for (const link of candidates) {
    if (isNode(link) && (link['@_rel'] ?? 'alternate') === 'alternate' && typeof link['@_href'] === 'string') {
      return link['@_href'];
    }
  }
  for (const link of candidates) {
    if (isNode(link) && typeof link['@_href'] === 'string') return link['@_href'];
    if (typeof link === 'string') return link;
  }
  return '';
}

function fromRss(item: XmlNode): FeedEntry {
  const guid = textOf(item.guid);
  return {
    title: textOf(item.title),
    url: linkHref(item.link) || (looksLikeUrl(guid) ? guid : '') || null,
    publishedAt: parseDate(
      textOf(item.pubDate) || textOf(item['dc:date']) || textOf(item.published) || textOf(item.updated),
    ),
    summaryHtml: textOf(item.description),
    contentHtml: textOf(item['content:encoded']),
    authors: asArray(item['dc:creator'] ?? item.author)
      .map(textOf)
      .filter(Boolean),
  };
}

function fromAtom(entry: XmlNode): FeedEntry {
  const id = textOf(entry.id);
  return {
    title: textOf(entry.title),
    url: linkHref(entry.link) || (looksLikeUrl(id) ? id : '') || null,
    publishedAt: parseDate(textOf(entry.published) || textOf(entry.updated)),
    summaryHtml: textOf(entry.summary),
    contentHtml: textOf(entry.content),
    authors: asArray(entry.author)
      .map((author) => (isNode(author) ? textOf(author.name) : textOf(author)))
      .filter(Boolean),
  };
}

export function parseFeed(xml: string): FeedEntry[] {
  const doc = parseXml(xml);
  const channel = isNode(doc.rss) ? doc.rss.channel : undefined;
  if (isNode(channel)) return asArray(channel.item).filter(isNode).map(fromRss);
  if (isNode(doc.feed)) return asArray(doc.feed.entry).filter(isNode).map(fromAtom);
  const rdf = doc['rdf:RDF'];
  if (isNode(rdf)) return asArray(rdf.item).filter(isNode).map(fromRss);
  throw new Error('Response is not an RSS or Atom feed');
}

export async function fetchFeed(
  spec: { url: string; digest?: DigestOptions },
  ctx: FetchContext,
): Promise<FetchResult> {
  const entries = parseFeed(await fetchText(spec.url, { robots: 'feed' }));
  const items: RawItem[] = [];
  const mentions: RawMention[] = [];
  let undated = 0;

  for (const entry of entries) {
    const url = entry.url ? cleanUrl(entry.url, spec.url) : null;
    if (!url) continue;
    if (!entry.publishedAt) {
      undated++;
      continue;
    }
    if (entry.publishedAt < ctx.matchSince) continue;

    const title = plainText(entry.title);
    const summary = plainText(entry.summaryHtml);
    // Many feeds put a one-line teaser in the summary; top it up from the body when they do.
    const snippet = summary.length >= 80 ? summary : [summary, plainText(entry.contentHtml)].filter(Boolean).join(' — ');
    items.push({
      url,
      title,
      publishedAt: entry.publishedAt,
      snippet: truncate(snippet, SNIPPET_MAX),
      authors: entry.authors.map(plainText).slice(0, 4),
    });

    const { digest } = spec;
    const isCurrentIssue = entry.publishedAt >= ctx.since;
    if (digest && isCurrentIssue && (!digest.titlePattern || digest.titlePattern.test(title))) {
      const found = extractMentions(entry.contentHtml || entry.summaryHtml, { issueUrl: url, issueDate: entry.publishedAt });
      mentions.push(...found.map((mention) => ({ ...mention, corroborateOnly: digest.corroborateOnly })));
    }
  }

  return { items, mentions, note: undated ? `${undated} undated entries skipped` : undefined };
}
