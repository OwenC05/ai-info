import { describe, expect, it } from 'vitest';
import { groupByLetter, indexLetter, letterId, originLabel, originPath } from './glossary-list';

describe('the letter a term is filed under', () => {
  it('is its first letter, in capitals and without an accent', () => {
    expect(indexLetter('KV cache')).toBe('K');
    expect(indexLetter('ablation')).toBe('A');
    expect(indexLetter('Élan vital')).toBe('E');
    expect(indexLetter('"Exotic" smooth structure')).toBe('E');
    expect(indexLetter('(Re)training')).toBe('R');
  });

  it('is "0–9" for a number and "Other" for anything that is not A to Z', () => {
    expect(indexLetter('3D Gaussian splatting')).toBe('0–9');
    expect(indexLetter('π0')).toBe('Other');
    expect(indexLetter('…')).toBe('Other');
  });

  it('has an id that a link can point at', () => {
    expect(letterId('K')).toBe('letter-k');
    expect(letterId('0–9')).toBe('letter-0-9');
    expect(letterId('Other')).toBe('letter-other');
  });
});

describe('the glossary grouped by letter', () => {
  const entries = ['(Re)training', '3D Gaussian splatting', 'Ablation', 'annualised revenue', 'KV cache', 'Reward hacking', 'π0'].map((term) => ({ term }));

  it('has a group for each letter in use, and no others, numbers first and the rest last', () => {
    expect(groupByLetter(entries).map((group) => group.letter)).toEqual(['0–9', 'A', 'K', 'R', 'Other']);
  });

  it('keeps the entries of a letter in the order they came in', () => {
    const groups = Object.fromEntries(groupByLetter(entries).map((group) => [group.letter, group.entries.map((each) => each.term)]));
    expect(groups.A).toEqual(['Ablation', 'annualised revenue']);
    expect(groups.R).toEqual(['(Re)training', 'Reward hacking']);
  });

  it('is empty for an empty glossary', () => {
    expect(groupByLetter([])).toEqual([]);
  });
});

describe('where a concept was first explained', () => {
  const inStory = { term: 'KV cache', date: '2026-12-05', story: 3 };
  const inDeepDive = { term: 'Ablation', date: '2026-12-05', story: null };

  it('names the day and the story, or the deep dive', () => {
    expect(originLabel(inStory, '2026')).toBe('First explained on Saturday 5 December, story 3');
    expect(originLabel(inDeepDive, '2026')).toBe('First explained on Saturday 5 December, in the deep dive');
  });

  it('adds the year once the newest edition is from a later one', () => {
    expect(originLabel(inStory, '2027')).toBe('First explained on Saturday 5 December 2026, story 3');
  });

  it('links to the term in the briefing, or in the deep dive', () => {
    expect(originPath(inStory)).toBe('/e/2026-12-05#term-kv-cache');
    expect(originPath(inDeepDive)).toBe('/e/2026-12-05/deep-dive#term-ablation');
    expect(originPath({ term: 'Mixture of experts (MoE)', date: '2026-12-04', story: 1 })).toBe('/e/2026-12-04#term-mixture-of-expert');
  });
});
