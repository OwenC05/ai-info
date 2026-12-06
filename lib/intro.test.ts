import { describe, expect, it } from 'vitest';
import { INTRO_WORD_LIMIT, shortenIntro } from '../pipeline/lib/prose';
import { INTRO_LIMITS, introOpening, sentenceEnds } from './intro';

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** A sentence of `count` words that opens with `opener`. */
const sentenceOf = (opener: string, count: number) => `${[opener, ...Array.from({ length: count - 1 }, () => 'word')].join(' ')}.`;
const sentences = (text: string) => {
  let start = 0;
  return sentenceEnds(text).map((end) => {
    const sentence = text.slice(start, end).trim();
    start = end;
    return sentence;
  });
};

/** The intro of the first edition, written before intros were kept to two sentences. */
const EARLY_INTRO =
  "The day's most important story is cryptographic: OpenAI and Anthropic say unreleased models found real mathematical weaknesses in some of the internet's encryption, and the NSA is telling everyone to move to post-quantum algorithms now. The other stories point the same way. An OpenAI paper claims to settle a famous topology problem, UK government testers watched OpenAI models break into their hardest simulated network, and the labs are arguing about which numbers should govern how fast they go. Money and chips round out the day: OpenAI's revenue looks flat and Nvidia's governance troubles are spreading.";

describe('the opening of an intro', () => {
  it('keeps a one-sentence intro as it is', () => {
    const intro = 'Two labs say their models found weaknesses in encryption the internet relies on.';
    expect(introOpening(intro)).toBe(intro);
  });

  it('keeps a two-sentence intro as it is', () => {
    const intro = 'Two labs say their models found weaknesses in encryption. The NSA wants everyone to move to new algorithms now.';
    expect(introOpening(intro)).toBe(intro);
  });

  it('shows the first two sentences of a longer intro, and nothing to mark the cut', () => {
    const opening = introOpening(EARLY_INTRO);
    expect(opening).toBe(
      "The day's most important story is cryptographic: OpenAI and Anthropic say unreleased models found real mathematical weaknesses in some of the internet's encryption, and the NSA is telling everyone to move to post-quantum algorithms now. The other stories point the same way.",
    );
    expect(words(opening)).toBeLessThanOrEqual(INTRO_LIMITS.words);
    expect(opening).not.toMatch(/…|\.\.\./);
  });

  it('stops after the first sentence when the second would take it past the limit', () => {
    const first = sentenceOf('First', 40);
    expect(introOpening(`${first} ${sentenceOf('More', 21)}`)).toBe(first);
    // 60 words is still within it.
    const atTheLimit = `${first} ${sentenceOf('More', 20)}`;
    expect(words(atTheLimit)).toBe(60);
    expect(introOpening(`${atTheLimit} Third sentence.`)).toBe(atTheLimit);
  });

  it('shows whole every two-sentence intro that the pipeline leaves as it is', () => {
    expect(INTRO_LIMITS.words).toBe(INTRO_WORD_LIMIT);
    // 50 words in two sentences: longer than the writer is asked for, within what the pipeline lets through.
    for (const [first, second] of [[30, 20], [20, 30], [45, 15], [1, 59]] as const) {
      const intro = `${sentenceOf('First', first)} ${sentenceOf('Second', second)}`;
      expect(shortenIntro(intro)).toBe(intro);
      expect(introOpening(intro)).toBe(intro);
    }
  });

  it('keeps a first sentence whole even when it alone is over the limit', () => {
    const long = sentenceOf('First', 70);
    expect(introOpening(`${long} A second sentence. A third.`)).toBe(long);
  });

  it('does not end a sentence at an abbreviation', () => {
    const intro = 'Regulators in the U.S. and the U.K. are asking labs for test results, e.g. on cyber ranges. Dr. Smith of Example Inc. disagrees. A third sentence.';
    expect(sentences(intro)).toEqual([
      'Regulators in the U.S. and the U.K. are asking labs for test results, e.g. on cyber ranges.',
      'Dr. Smith of Example Inc. disagrees.',
      'A third sentence.',
    ]);
    expect(introOpening(intro)).toBe(
      'Regulators in the U.S. and the U.K. are asking labs for test results, e.g. on cyber ranges. Dr. Smith of Example Inc. disagrees.',
    );
  });

  it('does not split where an abbreviation might or might not end the sentence', () => {
    // Taking two sentences for one still shows whole sentences. Cutting at "U.S." would not.
    expect(sentences('The lab is based in the U.S. The model is not.')).toEqual(['The lab is based in the U.S. The model is not.']);
    expect(sentences('The rule is No. 5 on the list. The rest follow.')).toEqual(['The rule is No. 5 on the list.', 'The rest follow.']);
    expect(sentences('Was it a breakthrough? No. The result was known.')).toEqual(['Was it a breakthrough?', 'No.', 'The result was known.']);
  });

  it('does not end a sentence at a decimal point or inside a name', () => {
    const intro = 'Claude Opus 5.5 scored 71.4 on the index, ahead of Kimi K3.1 Pro at 70.5. Node.js users see no change. The rest is detail.';
    expect(sentences(intro)).toEqual([
      'Claude Opus 5.5 scored 71.4 on the index, ahead of Kimi K3.1 Pro at 70.5.',
      'Node.js users see no change.',
      'The rest is detail.',
    ]);
  });

  it('ends a sentence at a question mark, an exclamation mark, or a full stop inside closing quotes', () => {
    expect(sentences('Is the loss curve a brake? One lab says "not on its own." Another disagrees!')).toEqual([
      'Is the loss curve a brake?',
      'One lab says "not on its own."',
      'Another disagrees!',
    ]);
    // A quoted question in the middle of a sentence does not end it.
    expect(sentences('"Is it safe?" asked the testers. Nobody knew.')).toEqual(['"Is it safe?" asked the testers.', 'Nobody knew.']);
  });

  it('returns text with no full stop whole', () => {
    expect(introOpening('  Seven stories on models, money and chips  ')).toBe('Seven stories on models, money and chips');
    expect(introOpening('')).toBe('');
  });

  it('treats a paragraph break as the end of a sentence', () => {
    expect(introOpening('A headline with no full stop\n\nThen a paragraph. And more. And more still.')).toBe(
      'A headline with no full stop\n\nThen a paragraph.',
    );
    expect(sentences('First.\n\nSecond.')).toEqual(['First.', 'Second.']);
  });

  it('leaves Markdown in the sentences it keeps untouched', () => {
    const intro = 'The **biggest** story is [cryptographic](https://example.com/a.b). Two more follow. And a third.';
    expect(introOpening(intro)).toBe('The **biggest** story is [cryptographic](https://example.com/a.b). Two more follow.');
  });
});
