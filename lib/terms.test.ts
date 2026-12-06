import { describe, expect, it } from 'vitest';
import type { GlossaryEntry } from './glossary';
import { deepDiveTerms, originHref, placeMarks, storyTerms, termPatterns, type Markable, type TextRun } from './terms';

const plain = (text: string): TextRun => ({ text, markable: true });
/** Text inside a link, code or a heading. */
const closed = (text: string): TextRun => ({ text, markable: false });

/** The words each concept is marked at, as `{ term: words }`, so a test reads as what the reader would see. */
function marked(runs: TextRun[], concepts: Markable[]): Record<string, string> {
  return Object.fromEntries(
    placeMarks(runs, concepts).map((mark) => [concepts[mark.concept]!.term, runs[mark.run]!.text.slice(mark.start, mark.end)]),
  );
}

describe('where a term is marked', () => {
  it('marks the anchor when the text contains it', () => {
    const runs = [plain('Loss misses reinforcement learning (RL) gains, and RL is riskier.')];
    const marks = placeMarks(runs, [{ term: 'Reinforcement learning (RL) post-training', anchor: 'RL' }]);
    expect(marks).toEqual([{ concept: 0, run: 0, start: 36, end: 38 }]);
  });

  it('prefers the anchor to an earlier use of the term itself', () => {
    const runs = [plain('KV cache sizes vary. Moving the key-value store to SSDs helps.')];
    expect(marked(runs, [{ term: 'KV cache', anchor: 'key-value store' }])).toEqual({ 'KV cache': 'key-value store' });
  });

  it('falls back to the term when the anchor is not in the text', () => {
    const runs = [plain('MiniMax moves much of the KV cache to SSDs.')];
    expect(marked(runs, [{ term: 'KV cache', anchor: 'key-value cache' }])).toEqual({ 'KV cache': 'KV cache' });
  });

  it('takes the anchor as written: the right words in another case are not the anchor', () => {
    const runs = [plain('Held-out data is kept back. Later, held-out data leaked.')];
    expect(placeMarks(runs, [{ term: 'Test set', anchor: 'held-out data' }])).toEqual([{ concept: 0, run: 0, start: 35, end: 48 }]);
  });

  it('finds a term without its bracketed part, by its bracketed abbreviation, or written in full', () => {
    const concept = [{ term: 'Mixture of experts (MoE)' }];
    expect(marked([plain('A mixture of experts model routes tokens.')], concept)).toEqual({ 'Mixture of experts (MoE)': 'mixture of experts' });
    expect(marked([plain('Most MoE models route tokens.')], concept)).toEqual({ 'Mixture of experts (MoE)': 'MoE' });
    expect(marked([plain('A mixture of experts (MoE) routes tokens.')], concept)).toEqual({
      'Mixture of experts (MoE)': 'mixture of experts (MoE)',
    });
  });

  it('treats hyphens, spaces and line breaks between the words as the same', () => {
    const concept = [{ term: 'Mixture of experts (MoE)' }];
    expect(marked([plain('a text-and-image mixture-of-experts model')], concept)).toEqual({ 'Mixture of experts (MoE)': 'mixture-of-experts' });
    expect(marked([plain('a mixture\nof experts model')], concept)).toEqual({ 'Mixture of experts (MoE)': 'mixture\nof experts' });
    expect(marked([plain('post quantum cryptography')], [{ term: 'Post-quantum cryptography (PQC)' }])).toEqual({
      'Post-quantum cryptography (PQC)': 'post quantum cryptography',
    });
  });

  it('ignores case, except for an abbreviation written in capitals', () => {
    expect(marked([plain('Ablation studies followed.')], [{ term: 'ablation' }])).toEqual({ ablation: 'Ablation' });
    expect(marked([plain('Its run rate doubled.')], [{ term: 'Annualised revenue (run rate)' }])).toEqual({
      'Annualised revenue (run rate)': 'run rate',
    });
    // "it" is a word. Only "IT" is the abbreviation.
    expect(marked([plain('The model wrote it, then it stopped. IT budgets grew.')], [{ term: 'Information technology (IT)' }])).toEqual({
      'Information technology (IT)': 'IT',
    });
  });

  it('matches whole words only', () => {
    expect(marked([plain('Open the URL in PERL.')], [{ term: 'Reinforcement learning (RL)' }])).toEqual({});
    expect(marked([plain('The ablationist ablated it.')], [{ term: 'Ablation' }])).toEqual({});
  });

  it('includes a plural ending in the mark', () => {
    const runs = [plain('Nvidia disclosed material weaknesses in its controls. Later ablations confirmed it.')];
    expect(marked(runs, [{ term: 'Material weakness', anchor: 'material weakness' }, { term: 'Ablation' }])).toEqual({
      'Material weakness': 'material weaknesses',
      Ablation: 'ablations',
    });
  });

  it('gives no mark to a concept the text never names', () => {
    const runs = [plain('Unlike earlier test ranges, it had no planted attack path.')];
    expect(placeMarks(runs, [{ term: 'Cyber range' }, { term: 'Elliptic curve cryptography (ECC)' }])).toEqual([]);
    expect(placeMarks([], [{ term: 'Cyber range' }])).toEqual([]);
    expect(placeMarks(runs, [{ term: '' }, { term: '()' }])).toEqual([]);
  });

  it('passes over a use inside a link, code or a heading and marks the next one', () => {
    const runs = [plain('See the '), closed('KV cache'), plain(' paper. The KV cache grows with context, and the KV cache is costly.')];
    expect(placeMarks(runs, [{ term: 'KV cache' }])).toEqual([{ concept: 0, run: 2, start: 12, end: 20 }]);
    // The same for an anchor.
    expect(placeMarks(runs, [{ term: 'Key-value cache', anchor: 'KV cache' }])).toEqual([{ concept: 0, run: 2, start: 12, end: 20 }]);
  });

  it('leaves a concept unmarked when its only use is inside a link', () => {
    expect(placeMarks([plain('Read '), closed('the KV cache paper'), plain('.')], [{ term: 'KV cache' }])).toEqual([]);
  });

  it('does not mark words that run across a link or bold text', () => {
    // "mixture of experts" is split between plain text and a link here, so there is no single place to put a button.
    const runs = [plain('A mixture of '), closed('experts'), plain(' model. Mixture of experts again.')];
    expect(marked(runs, [{ term: 'Mixture of experts' }])).toEqual({ 'Mixture of experts': 'Mixture of experts' });
  });

  it('sees a word that continues into the next piece of text', () => {
    // "RL" followed by a bold "HF" is the word "RLHF", not a use of "RL".
    expect(placeMarks([plain('Trained with RL'), plain('HF, then RL.')], [{ term: 'Reinforcement learning (RL)' }])).toEqual([
      { concept: 0, run: 1, start: 9, end: 11 },
    ]);
  });

  it('marks only the first use of each concept', () => {
    const runs = [plain('An ablation removes a part. A second ablation removes another.'), plain('Every ablation costs compute.')];
    expect(placeMarks(runs, [{ term: 'Ablation' }])).toEqual([{ concept: 0, run: 0, start: 3, end: 11 }]);
  });

  it('gives overlapping words to the longer phrase, and the other concept its next use', () => {
    const runs = [plain('Linear attention is cheaper than standard attention.')];
    const concepts = [{ term: 'Attention' }, { term: 'Linear attention' }];
    expect(marked(runs, concepts)).toEqual({ 'Linear attention': 'Linear attention', Attention: 'attention' });
    expect(placeMarks(runs, concepts).map((mark) => mark.concept)).toEqual([1, 0]);
  });

  it('leaves the shorter of two overlapping concepts unmarked when it has no other use', () => {
    const concepts = [{ term: 'Attention' }, { term: 'Linear attention' }];
    expect(marked([plain('Linear attention is cheaper.')], concepts)).toEqual({ 'Linear attention': 'Linear attention' });
  });

  it('returns the marks in reading order, whatever order the concepts are listed in', () => {
    const runs = [plain('First reward hacking, then held-out data.'), plain('Finally an ablation.')];
    const marks = placeMarks(runs, [{ term: 'Ablation' }, { term: 'Held-out data' }, { term: 'Reward hacking' }]);
    expect(marks.map((mark) => [mark.concept, mark.run])).toEqual([
      [2, 0],
      [1, 0],
      [0, 1],
    ]);
  });

  it('copes with punctuation in a term', () => {
    expect(marked([plain('Written in C++ (and a little C).')], [{ term: 'C++' }])).toEqual({ 'C++': 'C++' });
    expect(marked([plain('A 4-bit quantised model (Q4).')], [{ term: '4-bit quantisation [Q4]' }, { term: 'Quantised model (Q4)' }])).toEqual({
      'Quantised model (Q4)': 'quantised model (Q4)',
    });
  });

  it('lists each way of writing a term once', () => {
    expect(termPatterns('KV cache')).toHaveLength(1);
    expect(termPatterns('Mixture of experts (MoE)')).toHaveLength(3);
  });
});

describe('whether the reader has met a term', () => {
  const concept = (term: string, anchor?: string) => ({ term, explanation: `About ${term}.`, ...(anchor ? { anchor } : {}) });
  const edition = {
    date: '2026-12-05',
    stories: [
      { background: [concept('Post-quantum cryptography (PQC)', 'post-quantum cryptography')] },
      { background: [concept('Pretraining loss'), concept('KV cache', 'KV cache')] },
      { background: [concept('Mixture of experts (MoE)', 'mixture-of-experts'), concept('KV cache'), concept('Post-quantum cryptography')] },
    ],
    deepDive: { background: [concept('Reward hacking'), concept('Mixture-of-experts'), concept('Pretraining loss'), concept('Ablation')] },
  } as unknown as Parameters<typeof storyTerms>[0];

  const entry = (term: string, date: string, story: number | null): [string, GlossaryEntry] => [
    term.toLowerCase(),
    { term, explanation: `About ${term}.`, date, story },
  ];
  const known = new Map([entry('KV cache', '2026-12-03', 2), entry('Reward hacking', '2026-12-04', null)]);
  const byTerm = (terms: ReturnType<typeof storyTerms>) => Object.fromEntries(terms.map((term) => [term.term, term]));

  it('treats a concept no earlier edition or story explained as new', () => {
    const [term] = storyTerms(edition, 1, known);
    expect(term).toMatchObject({ term: 'Post-quantum cryptography (PQC)', id: 'term-post-quantum-cryptography', origin: null, listed: true, anchored: true });
    expect(storyTerms(edition, 1, known)).toHaveLength(1);
  });

  it('knows a concept an earlier edition explained, and where', () => {
    const terms = byTerm(storyTerms(edition, 2, known));
    expect(terms['KV cache']).toMatchObject({ origin: { date: '2026-12-03', story: 2 }, listed: true, anchored: true, anchor: 'KV cache' });
    expect(terms['Pretraining loss']?.origin).toBeNull();
  });

  it('carries the concepts of earlier stories into a later one, without their anchors', () => {
    const terms = byTerm(storyTerms(edition, 2, known));
    expect(terms['Post-quantum cryptography (PQC)']).toEqual({
      term: 'Post-quantum cryptography (PQC)',
      explanation: 'About Post-quantum cryptography (PQC).',
      id: 'term-post-quantum-cryptography',
      origin: { date: '2026-12-05', story: 1 },
      listed: false,
      anchored: false,
    });
  });

  it('lets only the first story to explain a concept carry the id the page is linked by', () => {
    const terms = byTerm(storyTerms(edition, 3, known));
    // Story 2 explained it on this page, but an earlier edition explained it first.
    expect(terms['KV cache']).toMatchObject({ origin: { date: '2026-12-03', story: 2 }, listed: true, anchored: false });
    // Story 1 explained it under a slightly different name.
    expect(terms['Post-quantum cryptography']).toMatchObject({ origin: { date: '2026-12-05', story: 1 }, listed: true, anchored: false });
    expect(terms['Mixture of experts (MoE)']).toMatchObject({ origin: null, anchored: true });
    // Carried over from story 2, and not listed twice because this story explains the others itself.
    expect(Object.keys(terms)).toEqual(['Mixture of experts (MoE)', 'KV cache', 'Post-quantum cryptography', 'Pretraining loss']);
    expect(terms['Pretraining loss']).toMatchObject({ origin: { date: '2026-12-05', story: 2 }, listed: false });
  });

  it('has nothing to mark for a story that does not exist', () => {
    expect(storyTerms(edition, 9, known)).toEqual([]);
  });

  it('counts every story of the edition as read before its deep dive', () => {
    const terms = byTerm(deepDiveTerms(edition, known));
    expect(terms['Reward hacking']).toMatchObject({ origin: { date: '2026-12-04', story: null }, anchored: true, listed: true });
    expect(terms['Mixture-of-experts']).toMatchObject({ id: 'term-mixture-of-expert', origin: { date: '2026-12-05', story: 3 } });
    expect(terms['Pretraining loss']?.origin).toEqual({ date: '2026-12-05', story: 2 });
    expect(terms['Ablation']?.origin).toBeNull();
    // The deep dive is its own page, so every one of its concepts is linked to there.
    expect(deepDiveTerms(edition, known).every((term) => term.anchored && term.listed)).toBe(true);
  });

  it('links a note to the place the term was first explained', () => {
    const briefing = { date: '2026-12-05', part: 'briefing' } as const;
    const deepDive = { date: '2026-12-05', part: 'deep-dive' } as const;
    const id = 'term-kv-cache';
    expect(originHref({ id, origin: null }, briefing)).toBeNull();
    expect(originHref({ id, origin: { date: '2026-12-03', story: 2 } }, briefing)).toBe('/e/2026-12-03#term-kv-cache');
    expect(originHref({ id, origin: { date: '2026-12-04', story: null } }, briefing)).toBe('/e/2026-12-04/deep-dive#term-kv-cache');
    // An earlier story of the page being read: the link stays on the page.
    expect(originHref({ id, origin: { date: '2026-12-05', story: 2 } }, briefing)).toBe('#term-kv-cache');
    // From the deep dive, the same story is on another page.
    expect(originHref({ id, origin: { date: '2026-12-05', story: 2 } }, deepDive)).toBe('/e/2026-12-05#term-kv-cache');
  });
});
