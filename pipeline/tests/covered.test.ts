import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dropCovered, loadCovered, renderCovered, type CoveredStory } from '../covered';
import { renderBrief } from '../triage';
import type { Item } from '../types';

const candidate = (url: string): Item => ({
  id: url,
  url,
  title: `Title of ${url}`,
  sourceId: 'openai',
  sourceName: 'OpenAI',
  kind: 'lab',
  publishedAt: '2026-12-06T15:00:00.000Z',
  snippet: '',
  authors: [],
  signals: {},
  alsoSeenIn: [],
  mentions: [],
});

type Piece = [headline: string, ...urls: string[]];

const links = (urls: string[]) => urls.map((url) => ({ name: 'Source', url, read: true }));

/** An edition file, reduced to the parts that say what it covered. */
const edition = (stories: Piece[], [title, ...urls]: Piece) => ({
  stories: stories.map(([headline, ...storyUrls]) => ({ headline, sources: links(storyUrls) })),
  deepDive: { title, sources: links(urls) },
});

const TODAY = '2026-12-07';

describe('loadCovered', () => {
  let dir: string;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'covered-'));
    const save = (name: string, value: unknown) => writeFile(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
    await Promise.all([
      save('2026-12-07.json', edition([['Today, being written again', 'https://example.com/today']], ['Today in depth', 'https://example.com/today-deep'])),
      save(
        '2026-12-06.json',
        edition(
          [['Lab releases a model', 'https://www.example.com/model/', 'https://news.example.com/model-coverage']],
          ['How the model works', 'https://arxiv.org/pdf/2612.01234v2'],
        ),
      ),
      save('2026-12-05.json', '{ not json'),
      save('2026-12-04.json', edition([['Chip export rules change', 'https://example.com/chips']], ['Why chips matter', 'https://example.com/chips-deep'])),
      save('2026-12-03.json', { stories: 'not a list', deepDive: null }),
      save('2026-11-28.json', edition([['Nine days back', 'https://example.com/nine']], ['Nine days back, in depth', 'https://example.com/nine-deep'])),
      save('2026-11-27.json', edition([['Too old to remember', 'https://example.com/old']], ['Too old, in depth', 'https://example.com/old-deep'])),
      save('notes.json', edition([['Not an edition file', 'https://example.com/notes']], ['Notes', 'https://example.com/notes-deep'])),
    ]);
  });

  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('lists the stories and deep dives of earlier editions, newest edition first', async () => {
    const covered = await loadCovered(dir, TODAY);
    expect(covered.map((story) => `${story.date} ${story.deepDive ? 'deep dive' : 'story'}: ${story.headline}`)).toEqual([
      '2026-12-06 story: Lab releases a model',
      '2026-12-06 deep dive: How the model works',
      '2026-12-04 story: Chip export rules change',
      '2026-12-04 deep dive: Why chips matter',
      '2026-11-28 story: Nine days back',
      '2026-11-28 deep dive: Nine days back, in depth',
    ]);
  });

  it("leaves out today's own edition, editions older than nine days and files that are not editions", async () => {
    const headlines = (await loadCovered(dir, TODAY)).map((story) => story.headline);
    expect(headlines).not.toContain('Today, being written again');
    expect(headlines).not.toContain('Too old to remember');
    expect(headlines).not.toContain('Not an edition file');
  });

  it('remembers fewer days when asked to', async () => {
    const dates = new Set((await loadCovered(dir, TODAY, 3)).map((story) => story.date));
    expect([...dates]).toEqual(['2026-12-06', '2026-12-04']);
  });

  it('records each page by its identity, not by how its address was written', async () => {
    const [story, deepDive] = await loadCovered(dir, TODAY);
    expect(story?.pages).toEqual(['example.com/model', 'news.example.com/model-coverage']);
    expect(deepDive?.pages).toEqual(['arxiv.org/abs/2612.01234']);
  });

  it('has nothing to report when there is no folder of editions', async () => {
    expect(await loadCovered(path.join(dir, 'missing'), TODAY)).toEqual([]);
  });
});

const COVERED: CoveredStory[] = [
  { date: '2026-12-06', headline: 'Lab releases a model', deepDive: false, pages: ['example.com/model', 'news.example.com/model-coverage'] },
  { date: '2026-12-06', headline: 'How the model works', deepDive: true, pages: ['arxiv.org/abs/2612.01234'] },
  { date: '2026-12-04', headline: 'Chip export rules change', deepDive: false, pages: ['example.com/chips'] },
];

describe('dropCovered', () => {
  it('takes out the candidates that earlier editions were written from', () => {
    const again = candidate('https://example.com/model');
    const samePaper = candidate('https://huggingface.co/papers/2612.01234');
    const unseen = candidate('https://example.com/model-two');
    const { fresh, dropped } = dropCovered([again, samePaper, unseen], COVERED);
    expect(fresh).toEqual([unseen]);
    expect(dropped).toEqual([again, samePaper]);
  });

  it('keeps every candidate when there are no earlier editions', () => {
    const items = [candidate('https://example.com/model'), candidate('https://example.com/chips')];
    expect(dropCovered(items, [])).toEqual({ fresh: items, dropped: [] });
  });
});

describe('renderCovered', () => {
  it('lists each edition under its date and marks the deep dive', () => {
    expect(renderCovered(COVERED)).toBe(
      [
        'Edition of Sunday 6 December',
        '- Lab releases a model',
        '- Deep dive: How the model works',
        '',
        'Edition of Friday 4 December',
        '- Chip export rules change',
      ].join('\n'),
    );
  });
});

describe('renderBrief', () => {
  const brief = { today: 'Monday 7 December 2026', since: 'Saturday 5 December 2026 at 17:10 UTC' };
  const items = [candidate('https://example.com/model-two')];

  it('tells the editor what the reader has already read, ahead of the candidates', () => {
    const message = renderBrief(items, { ...brief, covered: COVERED });
    expect(message).toContain(`<already_covered>\n${renderCovered(COVERED)}\n</already_covered>`);
    expect(message.indexOf('<already_covered>')).toBeLessThan(message.indexOf('<candidates>'));
    expect(message).toContain('[1] OpenAI');
  });

  it('says nothing about earlier editions when there are none', () => {
    expect(renderBrief(items, brief)).not.toContain('already_covered');
    expect(renderBrief(items, { ...brief, covered: [] })).not.toContain('already_covered');
  });
});
