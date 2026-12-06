import { describe, expect, it } from 'vitest';
import { countWords, INTRO_WORD_LIMIT, paragraphLengths, shortenIntro, splitSentences } from '../lib/prose';

const words = (count: number, word = 'word') => Array.from({ length: count }, () => word).join(' ');

describe('splitSentences', () => {
  it('splits at full stops, question marks and exclamation marks', () => {
    expect(splitSentences('Labs are racing. Is that safe? Nobody knows! More tomorrow.')).toEqual([
      'Labs are racing.',
      'Is that safe?',
      'Nobody knows!',
      'More tomorrow.',
    ]);
    expect(splitSentences('No full stop at the end')).toEqual(['No full stop at the end']);
    expect(splitSentences('  ')).toEqual([]);
  });

  it('does not end a sentence at an abbreviation', () => {
    expect(splitSentences('The U.S. Senate voted on chips. The U.K. followed.')).toEqual(['The U.S. Senate voted on chips.', 'The U.K. followed.']);
    expect(splitSentences('Rules in the U.S. changed today. Labs reacted.')).toEqual(['Rules in the U.S. changed today.', 'Labs reacted.']);
    expect(splitSentences('Some labs, e.g. Anthropic, published. Others did not.')).toEqual(['Some labs, e.g. Anthropic, published.', 'Others did not.']);
    expect(splitSentences('Nvidia Corp. Chief Jensen Huang testified. Shares fell.')).toEqual(['Nvidia Corp. Chief Jensen Huang testified.', 'Shares fell.']);
    expect(splitSentences('Dr. Kaplan and J. Pachocki disagree. Both published curves.')).toEqual([
      'Dr. Kaplan and J. Pachocki disagree.',
      'Both published curves.',
    ]);
    expect(splitSentences('Sen. Warren has a Ph.D. in law. Her bill is due at 7 a.m. London time.')).toEqual([
      'Sen. Warren has a Ph.D. in law.',
      'Her bill is due at 7 a.m. London time.',
    ]);
  });

  it('does not split where it cannot be sure, so that no sentence is cut short', () => {
    // A sentence that opens in lower case, and one that ends in an abbreviation.
    expect(splitSentences('It shipped on Friday. o3 was faster.')).toEqual(['It shipped on Friday. o3 was faster.']);
    expect(splitSentences('It was made in the U.S. The rest came later.')).toEqual(['It was made in the U.S. The rest came later.']);
    expect(splitSentences('Use it to compare models, benchmarks, etc. and move on.')).toEqual(['Use it to compare models, benchmarks, etc. and move on.']);
  });

  it('does not end a sentence at a decimal point, but does after a number that closes one', () => {
    expect(splitSentences('GPT-5.5 scored 0.876 against 0.902. Claude Opus 5.5 was not tested.')).toEqual([
      'GPT-5.5 scored 0.876 against 0.902.',
      'Claude Opus 5.5 was not tested.',
    ]);
    expect(splitSentences('The best model is still Opus 5.5. Sonnet 5.5 is close.')).toEqual(['The best model is still Opus 5.5.', 'Sonnet 5.5 is close.']);
    expect(splitSentences('A task cost $1.74 with M4. 2027 may be cheaper.')).toEqual(['A task cost $1.74 with M4.', '2027 may be cheaper.']);
  });

  it('keeps a closing quote or bracket with its sentence', () => {
    expect(splitSentences('He called it "a turning point." Others were cooler (for now.) Then it shipped.')).toEqual([
      'He called it "a turning point."',
      'Others were cooler (for now.)',
      'Then it shipped.',
    ]);
    expect(splitSentences('It ended. "Nobody expected that," she said.')).toEqual(['It ended.', '"Nobody expected that," she said.']);
  });
});

describe('shortenIntro', () => {
  it('leaves an intro within the limit as it is, however many sentences it has', () => {
    const intro = 'A day about verification. Three stories turn on who checks the claim. One does not.';
    expect(shortenIntro(intro)).toBe(intro);
    expect(shortenIntro(`  ${intro}\n`)).toBe(intro);
    const atTheLimit = `${words(INTRO_WORD_LIMIT - 1)} end.`;
    expect(countWords(atTheLimit)).toBe(INTRO_WORD_LIMIT);
    expect(shortenIntro(atTheLimit)).toBe(atTheLimit);
  });

  it('keeps the first two sentences of an intro over the limit', () => {
    const first = `The most important story today is about cryptography and ${words(20)}.`;
    const second = 'The other stories point the same way.';
    const intro = `${first} ${second} Then ${words(30)}. Money and chips round out the day.`;
    expect(countWords(intro)).toBeGreaterThan(INTRO_WORD_LIMIT);
    expect(shortenIntro(intro)).toBe(`${first} ${second}`);
  });

  it('never cuts inside a sentence, so one long sentence is kept whole', () => {
    const oneSentence = `Today ${words(70)} and nothing else.`;
    expect(shortenIntro(oneSentence)).toBe(oneSentence);
    const twoLong = `First ${words(40)}. Second ${words(40)}.`;
    expect(shortenIntro(twoLong)).toBe(twoLong);
    expect(shortenIntro(`${twoLong} A third sentence.`)).toBe(twoLong);
  });

  it('does not take an abbreviation or a decimal for the end of a sentence', () => {
    const first = `The U.S. and the U.K. both moved on GPT-5.5 and Opus 5.5 today, ${words(25)}.`;
    const second = `Everything else, e.g. the funding news, follows from that and ${words(10)}.`;
    const intro = `${first} ${second} Also ${words(20)}. A fourth sentence.`;
    expect(countWords(intro)).toBeGreaterThan(INTRO_WORD_LIMIT);
    expect(shortenIntro(intro)).toBe(`${first} ${second}`);
  });
});

describe('paragraphLengths', () => {
  it('counts the words of each paragraph and skips headings, lists and code', () => {
    const body = [
      '## The problem',
      words(68),
      '- a list item\n- another list item',
      '1. a numbered item',
      '```\nsome code here\n```',
      '> a quotation',
      words(125),
    ].join('\n\n');
    expect(paragraphLengths(body)).toEqual([68, 125]);
    expect(paragraphLengths('')).toEqual([]);
  });
});
