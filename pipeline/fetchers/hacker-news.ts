import { fetchJson } from '../lib/http';
import { mapLimit } from '../lib/pool';
import { parseDate, plainText } from '../lib/text';
import { cleanUrl } from '../lib/url';
import type { FetchContext, FetchResult, RawItem } from '../types';

interface HnHit {
  objectID: string;
  title: string | null;
  url: string | null;
  points: number | null;
  num_comments: number | null;
  created_at: string;
}

/**
 * Stories above a points threshold whose title matches any of the queries. The match is
 * loose on purpose (a query like "model" also finds cars); relevance is decided at triage.
 */
export async function fetchHackerNews(
  spec: { queries: string[]; minPoints: number },
  ctx: FetchContext,
): Promise<FetchResult> {
  const sinceSeconds = Math.floor(ctx.since.getTime() / 1000);
  const hits = new Map<string, HnHit>();

  await mapLimit(spec.queries, 4, async (query) => {
    const params = new URLSearchParams({
      tags: 'story',
      query,
      restrictSearchableAttributes: 'title',
      numericFilters: `created_at_i>${sinceSeconds},points>=${spec.minPoints}`,
      hitsPerPage: '50',
    });
    const data = await fetchJson<{ hits: HnHit[] }>(`https://hn.algolia.com/api/v1/search_by_date?${params}`);
    for (const hit of data.hits) hits.set(hit.objectID, hit);
  });

  const items: RawItem[] = [];
  for (const hit of hits.values()) {
    const hnUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
    const title = plainText(hit.title);
    if (!title) continue;
    items.push({
      // Text posts (Ask HN and the like) have no outbound link; the discussion is the story.
      url: (hit.url && cleanUrl(hit.url)) || hnUrl,
      title,
      publishedAt: parseDate(hit.created_at),
      signals: { hnPoints: hit.points ?? 0, hnComments: hit.num_comments ?? 0, hnUrl },
    });
  }
  return { items, mentions: [] };
}
