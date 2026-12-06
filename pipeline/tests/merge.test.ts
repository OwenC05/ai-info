import { describe, expect, it } from 'vitest';
import { capPapers, mergeResults, type SourceResult } from '../ingest';
import type { Item, RawItem, RawMention, Source, SourceKind } from '../types';

const since = new Date('2026-12-04T06:00:00Z');
const inWindow = new Date('2026-12-04T15:00:00Z');
const beforeWindow = new Date('2026-12-03T12:00:00Z');

const source = (id: string, kind: SourceKind): Source => ({
  id,
  name: id,
  kind,
  fetcher: { type: 'feed', url: `https://${id}.example.com/feed` },
});

const from = (src: Source, items: RawItem[] = [], mentions: RawMention[] = []): SourceResult => ({
  source: src,
  result: { items, mentions },
});

const mention = (url: string, title: string, issueDate: Date | null = inWindow): RawMention => ({
  url,
  title,
  blurb: `About ${title}`,
  issueUrl: 'https://tldr.tech/ai/2026-12-04',
  issueDate,
});

const anthropic = source('anthropic', 'lab');
const techcrunch = source('techcrunch', 'news');
const hackerNews = source('hacker-news', 'community');
const tldr = source('tldr-ai', 'digest');
const papers = source('hf-daily-papers', 'papers');

describe('mergeResults', () => {
  it('attaches a newsletter link to the source item it points at', () => {
    const items = mergeResults(
      [
        from(anthropic, [{ url: 'https://www.anthropic.com/research/pacing', title: 'Pacing the frontier', publishedAt: inWindow }]),
        from(tldr, [], [mention('https://anthropic.com/research/pacing/?utm_source=tldrai', 'Anthropic on pacing')]),
      ],
      since,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ sourceId: 'anthropic', kind: 'lab', title: 'Pacing the frontier' });
    expect(items[0]?.mentions.map((m) => m.sourceId)).toEqual(['tldr-ai']);
  });

  it('brings back an older story only when something in the window links to it', () => {
    const older = (slug: string): RawItem => ({
      url: `https://www.anthropic.com/research/${slug}`,
      title: slug,
      publishedAt: beforeWindow,
    });
    const items = mergeResults(
      [
        from(anthropic, [older('honeytokens'), older('unmentioned')]),
        from(tldr, [], [mention('https://www.anthropic.com/research/honeytokens', 'Containing AI agents with honeytokens')]),
      ],
      since,
    );
    expect(items.map((i) => i.title)).toEqual(['honeytokens']);
    expect(items[0]).toMatchObject({ sourceId: 'anthropic', publishedAt: beforeWindow.toISOString() });
  });

  it('turns a story only a newsletter linked to into its own candidate', () => {
    const items = mergeResults([from(tldr, [], [mention('https://minimax.io/blog/m4', 'MiniMax M4')])], since);
    expect(items[0]).toMatchObject({
      kind: 'digest',
      sourceName: 'via tldr-ai',
      title: 'MiniMax M4',
      snippet: 'About MiniMax M4',
      url: 'https://minimax.io/blog/m4',
    });
  });

  it('uses a corroborate-only link as a signal but never as a new candidate', () => {
    const items = mergeResults(
      [
        from(anthropic, [{ url: 'https://www.anthropic.com/research/pacing', title: 'Pacing the frontier', publishedAt: beforeWindow }]),
        from(tldr, [], [
          { ...mention('https://www.anthropic.com/research/pacing', 'the pacing post'), corroborateOnly: true },
          { ...mention('https://github.com/ggml-org/llama.cpp/pull/1', 'a pull request'), corroborateOnly: true },
        ]),
      ],
      since,
    );
    expect(items.map((i) => i.title)).toEqual(['Pacing the frontier']);
    expect(items[0]?.mentions).toHaveLength(1);
  });

  it('ignores links from issues published before the window', () => {
    const items = mergeResults([from(tldr, [], [mention('https://minimax.io/blog/m4', 'MiniMax M4', beforeWindow)])], since);
    expect(items).toEqual([]);
  });

  it('lets the more primary source describe a story, whichever arrives first', () => {
    const lab: RawItem = { url: 'https://www.anthropic.com/news/launch', title: 'Official title', publishedAt: inWindow, snippet: 'Official summary' };
    const news: RawItem = { url: 'https://anthropic.com/news/launch/', title: 'Reposted title', publishedAt: inWindow };
    for (const order of [
      [from(techcrunch, [news]), from(anthropic, [lab])],
      [from(anthropic, [lab]), from(techcrunch, [news])],
    ]) {
      const items = mergeResults(order, since);
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ sourceId: 'anthropic', title: 'Official title', snippet: 'Official summary', alsoSeenIn: ['techcrunch'] });
    }
  });

  it('carries Hacker News points onto the story and keeps the larger thread', () => {
    const story = 'https://www.anthropic.com/research/pacing';
    const items = mergeResults(
      [
        from(anthropic, [{ url: story, title: 'Pacing the frontier', publishedAt: beforeWindow }]),
        from(hackerNews, [
          { url: story, title: 'Pacing the frontier', publishedAt: inWindow, signals: { hnPoints: 40, hnComments: 3, hnUrl: 'hn/1' } },
          { url: story, title: 'Pacing the frontier', publishedAt: inWindow, signals: { hnPoints: 178, hnComments: 92, hnUrl: 'hn/2' } },
          { url: story, title: 'Pacing the frontier', publishedAt: inWindow, signals: { hnPoints: 12, hnComments: 1, hnUrl: 'hn/3' } },
        ]),
      ],
      since,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      sourceId: 'anthropic',
      signals: { hnPoints: 178, hnComments: 92, hnUrl: 'hn/2' },
    });
  });

  it('drops undated items unless a scraper saw them appear on this run', () => {
    const items = mergeResults(
      [
        from(anthropic, [
          { url: 'https://ai.meta.com/blog/old/', title: 'Undated old', publishedAt: null },
          { url: 'https://ai.meta.com/blog/new/', title: 'Undated new', publishedAt: null, firstSeenThisRun: true },
        ]),
      ],
      since,
    );
    expect(items.map((i) => i.title)).toEqual(['Undated new']);
  });

  it('matches a newsletter link to a paper however the paper is linked', () => {
    const items = mergeResults(
      [
        from(papers, [{ url: 'https://arxiv.org/abs/2612.04936', title: 'Copanion', publishedAt: inWindow, signals: { hfUpvotes: 9 } }]),
        from(tldr, [], [mention('https://huggingface.co/papers/2612.04936', 'Copanion (paper)')]),
      ],
      since,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'papers', url: 'https://arxiv.org/abs/2612.04936' });
    expect(items[0]?.mentions).toHaveLength(1);
  });
});

describe('capPapers', () => {
  const paper = (id: string, upvotes: number, extra: Partial<Item> = {}): Item => ({
    id,
    url: `https://arxiv.org/abs/${id}`,
    title: id,
    sourceId: 'hf-daily-papers',
    sourceName: 'Hugging Face Daily Papers',
    kind: 'papers',
    publishedAt: inWindow.toISOString(),
    snippet: '',
    authors: [],
    signals: { hfUpvotes: upvotes },
    alsoSeenIn: [],
    mentions: [],
    ...extra,
  });

  it('keeps the most upvoted papers and anything corroborated elsewhere', () => {
    const lab: Item = { ...paper('lab-post', 0), kind: 'lab', signals: {} };
    const linked = paper('linked', 0, {
      mentions: [{ sourceId: 'tldr-ai', sourceName: 'TLDR AI', issueUrl: '', issueDate: null, title: '', blurb: '' }],
    });
    const discussed = paper('discussed', 1, { signals: { hfUpvotes: 1, hnPoints: 300 } });
    const result = capPapers([paper('low', 2), paper('top', 281), lab, linked, paper('mid', 40), discussed, paper('zero', 0)], 2);
    expect(result.dropped).toBe(2);
    expect(result.items.map((i) => i.id)).toEqual(['top', 'lab-post', 'linked', 'mid', 'discussed']);
  });
});
