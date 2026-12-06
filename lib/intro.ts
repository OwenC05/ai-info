/**
 * How much of an edition's intro the first screen has room for.
 *
 * The word limit is the one the pipeline writes to (`INTRO_WORD_LIMIT` in `pipeline/lib/prose.ts`), so that a
 * two-sentence intro it lets through is never cut here. A test holds the two numbers together.
 */
export const INTRO_LIMITS = { sentences: 2, words: 60 } as const;

/** Words that end in a full stop without ending a sentence. Compared in lower case, without the final full stop. */
const ABBREVIATIONS = new Set([
  'mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'sr', 'jr', 'vs', 'cf', 'al', 'approx', 'est', 'fig', 'eq', 'vol', 'inc', 'ltd', 'corp', 'co',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec',
]);

/** A full stop, question mark or exclamation mark, with any quote, bracket or emphasis mark that closes after it. */
const CANDIDATE = /([.!?…]+)["'”’)\]*_]*(?=\s|$)|\n\s*\n/g;
/** What may stand between a sentence end and the first letter of the next sentence. */
const OPENERS = /^[\s"'“‘([*_]+/;

const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** Whether the word before a full stop is an abbreviation: "U.S", "e.g", "Ph.D", a lone initial, or one from the list. */
function isAbbreviation(word: string, next: string): boolean {
  const bare = word.replace(/^[("'“‘[*_]+/, '');
  if (/^[A-Za-z]$/.test(bare) || /^[A-Za-z]+(?:\.[A-Za-z]+)+$/.test(bare)) return true;
  // "No. 5" is a number; "No." before anything else is an answer.
  if (/^nos?$/i.test(bare)) return /^\d/.test(next);
  return ABBREVIATIONS.has(bare.toLowerCase());
}

/**
 * Where each sentence of `text` ends, as offsets into it. The last offset is always the end of the text.
 *
 * When it cannot tell, it does not split: two sentences taken for one are still whole sentences, and a sentence cut
 * at "U.S." is not. So a full stop only ends a sentence when white space and then a capital letter, a digit or a
 * currency sign follow, and never after an abbreviation or between digits ("5.5").
 */
export function sentenceEnds(text: string): number[] {
  const ends: number[] = [];
  for (const match of text.matchAll(CANDIDATE)) {
    const mark = match[1];
    // A paragraph break ends a sentence even when the writer left out the full stop.
    const end = mark === undefined ? match.index : match.index + match[0].length;
    const rest = text.slice(end).replace(OPENERS, '');
    if (mark === undefined) {
      if (end > (ends.at(-1) ?? 0) && text.slice(ends.at(-1) ?? 0, end).trim() !== '') ends.push(end);
      continue;
    }
    if (rest === '') break;
    if (!/^[\p{Lu}\d$£€]/u.test(rest)) continue;
    const word = /\S*$/.exec(text.slice(0, match.index))?.[0] ?? '';
    if (mark === '.' && isAbbreviation(word, rest)) continue;
    ends.push(end);
  }
  const whole = text.trimEnd().length;
  if (ends.at(-1) !== whole) ends.push(whole);
  return ends;
}

/**
 * The opening of an intro: whole sentences only, at most two of them, and the second only when both together
 * are within 60 words.
 *
 * Editions written before intros were kept short have a paragraph that repeats the headlines listed under it.
 * The first sentence is always kept whole, even when it alone is over the limit, because half a sentence
 * reads worse than a long one. Nothing marks the cut: what is left reads as a complete intro.
 */
export function introOpening(intro: string, limits: { sentences: number; words: number } = INTRO_LIMITS): string {
  const text = intro.trim();
  const ends = sentenceEnds(text);
  let kept = ends[0] ?? text.length;
  for (const end of ends.slice(1, limits.sentences)) {
    if (countWords(text.slice(0, end)) > limits.words) break;
    kept = end;
  }
  return text.slice(0, kept).trimEnd();
}
