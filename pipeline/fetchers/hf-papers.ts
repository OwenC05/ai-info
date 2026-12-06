import { fetchJson } from '../lib/http';
import { parseDate, plainText, truncate } from '../lib/text';
import type { FetchContext, FetchResult, RawItem } from '../types';

interface HfDailyPaper {
  title?: string;
  numComments?: number;
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    upvotes?: number;
    publishedAt?: string;
    submittedOnDailyAt?: string;
    authors?: { name?: string }[];
  };
}

const ABSTRACT_MAX = 700;

/**
 * Hugging Face's community-curated daily list of arXiv papers. Items link to arXiv so they
 * line up with the same paper cited elsewhere.
 */
export async function fetchHfDailyPapers(ctx: FetchContext): Promise<FetchResult> {
  const entries = await fetchJson<HfDailyPaper[]>('https://huggingface.co/api/daily_papers?limit=100');
  const items: RawItem[] = [];
  for (const entry of entries) {
    const paper = entry.paper;
    if (!paper?.id) continue;
    // The day it was featured, not the day it was posted to arXiv: that is what makes it news here.
    const featuredAt = parseDate(paper.submittedOnDailyAt ?? paper.publishedAt);
    if (!featuredAt || featuredAt < ctx.since) continue;
    items.push({
      url: `https://arxiv.org/abs/${paper.id}`,
      title: plainText(paper.title ?? entry.title),
      publishedAt: featuredAt,
      snippet: truncate(plainText(paper.summary), ABSTRACT_MAX),
      authors: (paper.authors ?? [])
        .map((author) => author.name ?? '')
        .filter(Boolean)
        .slice(0, 4),
      signals: { hfUpvotes: paper.upvotes ?? 0, hfComments: entry.numComments ?? 0 },
    });
  }
  return { items, mentions: [] };
}
