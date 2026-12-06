import { describe, expect, it } from 'vitest';
import { buildGlossary, explainedBefore, explanationsIn, termId } from './glossary';
import { countWord, dayAndMonth, fullDate, londonTime, monthAndYear, webLink, weekday } from './format';

describe('formatting', () => {
  it('writes small counts as words', () => {
    expect(countWord(7)).toBe('seven');
    expect(countWord(1)).toBe('one');
    expect(countWord(12)).toBe('12');
  });

  it('formats an edition date as the calendar day it names', () => {
    expect(weekday('2026-12-05')).toBe('Saturday');
    expect(dayAndMonth('2026-12-05')).toBe('5 December');
    expect(fullDate('2027-01-01')).toBe('Friday 1 January');
    expect(monthAndYear('2026-12-31')).toBe('December 2026');
  });

  it('shows the time an edition was written in London time, winter and summer', () => {
    expect(londonTime('2026-12-05T05:15:00Z')).toBe('05:15');
    expect(londonTime('2026-06-05T05:15:00Z')).toBe('06:15');
  });

  it('only turns ordinary web addresses into links', () => {
    expect(webLink('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(webLink('javascript:alert(1)')).toBeNull();
    expect(webLink('data:text/html,<script>1</script>')).toBeNull();
    expect(webLink('not a url')).toBeNull();
  });
});

describe('the glossary', () => {
  const concept = (term: string, explanation = `About ${term}.`) => ({ term, explanation });
  const edition = (date: string, stories: ReturnType<typeof concept>[][], deepDive: ReturnType<typeof concept>[] = []) => ({
    date,
    stories: stories.map((background) => ({ background })),
    deepDive: { background: deepDive },
  });
  type Editions = Parameters<typeof buildGlossary>[0];

  const earlier = edition('2026-12-05', [[concept('Mixture of experts (MoE)', 'The first wording.')], [concept('KV cache')]], [concept('Reward hacking')]);
  const later = edition('2026-12-06', [[], [concept('Mixture-of-experts', 'The later wording.'), concept('ablation')]]);
  const editions = [later, earlier] as unknown as Editions;

  it('keeps the first explanation of each concept and sorts A to Z', () => {
    const glossary = buildGlossary(editions);
    expect(glossary.map((entry) => entry.term)).toEqual(['ablation', 'KV cache', 'Mixture of experts (MoE)', 'Reward hacking']);
    expect(glossary.find((entry) => entry.term.startsWith('Mixture'))).toMatchObject({ explanation: 'The first wording.', date: '2026-12-05' });
    expect(glossary.find((entry) => entry.term === 'ablation')?.date).toBe('2026-12-06');
  });

  it('records which story explained a concept, or the deep dive', () => {
    const where = Object.fromEntries(explanationsIn(earlier as unknown as Editions[number]).map((entry) => [entry.term, entry.story]));
    expect(where).toEqual({ 'Mixture of experts (MoE)': 1, 'KV cache': 2, 'Reward hacking': null });
    expect(buildGlossary(editions).find((entry) => entry.term === 'ablation')?.story).toBe(2);
  });

  it('knows what the reader had already met before an edition', () => {
    expect([...explainedBefore(editions, '2026-12-05').keys()]).toEqual([]);
    expect([...explainedBefore(editions, '2026-12-06').keys()]).toEqual(['mixture of expert', 'kv cache', 'reward hacking']);
  });

  it('gives a concept the same page anchor however it is written', () => {
    expect(termId('Mixture of experts (MoE)')).toBe('term-mixture-of-expert');
    expect(termId('Mixture-of-experts')).toBe('term-mixture-of-expert');
    expect(termId('KV cache')).toBe('term-kv-cache');
  });

  it('is empty when there are no editions', () => {
    expect(buildGlossary([])).toEqual([]);
  });
});
