export const countWords = (...texts: string[]): number => texts.join(' ').split(/\s+/).filter(Boolean).length;

/** A full stop, question mark or exclamation mark, with any closing quote or bracket, before a space or the end. */
const SENTENCE_END = /[.!?…]+["'”’)\]]*(?=\s|$)/g;
/** What a new sentence opens with: a capital or a figure, perhaps inside a quote or bracket. */
const SENTENCE_START = /^["'“‘([]?[\p{Lu}\p{N}]/u;
/** "J", "U.S", "e.g", "a.m", "Ph.D": letters with full stops between them. The stop after the last belongs to the abbreviation. */
const INITIALS = /^(?:\p{L}|(?:\p{L}{1,2}\.)+\p{L}{1,2})$/u;
/** Abbreviations that are usually followed by more of the same sentence. */
const ABBREVIATIONS = new Set(
  [
    'etc vs cf approx ca est no nos fig eq sec vol ch pp al max min',
    'mr mrs ms dr prof sen rep gov gen col lt capt st mt jr sr inc ltd corp co dept univ',
    'jan feb mar apr jun jul aug sep sept oct nov dec',
  ].flatMap((group) => group.split(' ')),
);

/**
 * Splits prose into sentences. A decimal point ("5.5") or the stop in an abbreviation ("U.S.",
 * "e.g.", "Inc.") does not end one. When in doubt it does not split, so that a sentence is never
 * cut short: one that ends in an abbreviation, or is followed by a sentence that opens in lower
 * case ("o3 scored..."), stays joined to the next.
 */
export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    const end = match.index + match[0].length;
    const rest = text.slice(end).trimStart();
    if (rest !== '' && !SENTENCE_START.test(rest)) continue;
    if (/^\.(?!\.)/.test(match[0])) {
      const word = /[^\s"'“‘([]*$/.exec(text.slice(0, match.index))?.[0] ?? '';
      if (INITIALS.test(word) || ABBREVIATIONS.has(word.toLowerCase())) continue;
    }
    sentences.push(text.slice(start, end).trim());
    start = end;
  }
  const last = text.slice(start).trim();
  if (last) sentences.push(last);
  return sentences;
}

/** The intro is asked for at about 40 words. Past this it pushes the headlines off the first screen of a phone. */
export const INTRO_WORD_LIMIT = 60;

/** An intro over the limit is kept to its first two sentences, whole. One within the limit comes back as it is. */
export function shortenIntro(intro: string, limit = INTRO_WORD_LIMIT): string {
  const text = intro.trim();
  if (countWords(text) <= limit) return text;
  return splitSentences(text).slice(0, 2).join(' ');
}

/** Word counts of the paragraphs in a Markdown article, leaving out headings, lists, tables, quotes and code. */
export function paragraphLengths(markdown: string): number[] {
  return markdown
    .split(/\n[ \t]*\n/)
    .map((block) => block.trim())
    .filter((block) => block !== '' && !/^(?:#{1,6}[ \t]|[-*+][ \t]|\d+[.)][ \t]|[|>]|`{3,}|~{3,})/.test(block))
    .map((block) => countWords(block));
}
