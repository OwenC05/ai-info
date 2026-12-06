import { describe, expect, it } from 'vitest';
import { sectionIds, sectionLabel } from './sections';

describe('the sections of a deep dive', () => {
  it('makes an id from the words of each heading', () => {
    expect(sectionIds(['The puzzle: superhuman at proofs, quiet on experiments', 'How far to trust this'])).toEqual([
      'section-the-puzzle-superhuman-at-proofs-quiet-on-experiments',
      'section-how-far-to-trust-this',
    ]);
  });

  it('gives the same heading the same id wherever it comes in the article', () => {
    const [first] = sectionIds(['What to watch']);
    expect(sectionIds(['Why it matters', 'What to watch'])[1]).toBe(first);
  });

  it('keeps the ids of two headings with the same words apart', () => {
    expect(sectionIds(['Results', 'Method', 'Results', 'Results'])).toEqual(['section-results', 'section-method', 'section-results-2', 'section-results-3']);
    // A heading that already ends in a number does not collide with a numbered copy.
    expect(new Set(sectionIds(['Results', 'Results', 'Results 2'])).size).toBe(3);
  });

  it('writes accents and punctuation out of the id, quotes of either kind included', () => {
    expect(sectionIds(['Poincaré’s “smooth” conjecture', "Poincaré's \"smooth\" conjecture?"])).toEqual([
      'section-poincare-s-smooth-conjecture',
      'section-poincare-s-smooth-conjecture-2',
    ]);
  });

  it('never takes an id the page uses for something else', () => {
    expect(sectionIds(['Content', 'Contents'])).toEqual(['section-content', 'section-contents']);
  });

  it('numbers a heading that has no letters or digits', () => {
    expect(sectionIds(['Intro', '***', ''])).toEqual(['section-intro', 'section-2', 'section-3']);
  });

  it('labels a section with its place in the article', () => {
    expect(sectionLabel(3, 11)).toBe('Section 3 of 11');
  });
});
