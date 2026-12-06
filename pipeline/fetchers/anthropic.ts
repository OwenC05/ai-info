import { fetchText } from '../lib/http';
import { mapLimit } from '../lib/pool';
import { parseDate } from '../lib/text';
import { cleanUrl } from '../lib/url';
import { asArray, isNode, parseXml, textOf } from '../lib/xml';
import type { FetchContext, FetchResult, RawItem } from '../types';

const SITEMAP_URL = 'https://www.anthropic.com/sitemap.xml';
/** Posts only: skips index pages and nested ones such as /research/team/<name>. */
const ARTICLE_PATH = /^\/(?:news|research)\/[^/]+$/;

/**
 * Anthropic publishes no feed, but its sitemap lists every post with a last-modified time.
 * Recently modified posts are checked against their own page metadata, because the sitemap
 * time also moves when an old post is edited.
 */
export async function fetchAnthropic(ctx: FetchContext): Promise<FetchResult> {
  const doc = parseXml(await fetchText(SITEMAP_URL, { robots: 'feed' }));
  if (!isNode(doc.urlset)) throw new Error('Unexpected sitemap format');

  const recent: { url: string; lastModified: Date }[] = [];
  for (const entry of asArray(doc.urlset.url)) {
    if (!isNode(entry)) continue;
    const url = cleanUrl(textOf(entry.loc));
    const lastModified = parseDate(textOf(entry.lastmod));
    if (!url || !lastModified || lastModified < ctx.matchSince) continue;
    if (ARTICLE_PATH.test(new URL(url).pathname)) recent.push({ url, lastModified });
  }

  let failed = 0;
  const metas = await mapLimit(recent, 4, async ({ url }) => {
    try {
      return await ctx.pageMeta.getOrFetch(url);
    } catch {
      failed++;
      return null;
    }
  });
  if (recent.length > 0 && failed === recent.length) throw new Error(`All ${failed} article pages failed to load`);

  const items: RawItem[] = [];
  recent.forEach(({ url, lastModified }, index) => {
    const meta = metas[index];
    if (!meta?.title) return;
    items.push({
      url,
      title: meta.title,
      publishedAt: parseDate(meta.publishedAt) ?? lastModified,
      snippet: ctx.pageMeta.describe(url) ?? '',
    });
  });
  return {
    items,
    mentions: [],
    note: failed ? `${failed} of ${recent.length} article pages failed` : undefined,
  };
}
