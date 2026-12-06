/** What the search reads of one glossary entry: its id on the page, its term and the text of its explanation. */
export interface SearchText {
  id: string;
  term: string;
  text: string;
}

/** An entry made ready for searching. Build these once with `prepareSearch`, then search them on every keystroke. */
export interface SearchEntry {
  id: string;
  /** The words of the term with a space before, between and after them, so that " kv" finds a word that starts with "kv". */
  term: string;
  /**
   * The term with its spaces closed up, from each of its words to the end: "kvcache" and "cache" for "KV cache".
   * This is how "kvcache" and "pre-training" find "KV cache" and "Pretraining".
   */
  runs: string[];
  /**
   * What the entry may be called, closed up: the whole term, the term without its brackets, and what is in the
   * brackets. "Mixture of experts (MoE)" is "mixtureofexpertsmoe", "mixtureofexperts" and "moe".
   */
  names: string[];
  /** The words of the explanation, spaced like `term`. */
  text: string;
}

/** The entries a search found, each list in the order the entries were given (A to Z on the glossary page). */
export interface SearchMatches {
  /**
   * Entries whose term matches, best first: the search is the term's name, then the term begins with it,
   * then a word of the term does, then it is inside a word.
   */
  inTerm: string[];
  /** Those of `inTerm` that the search names outright: the term itself, or the abbreviation in its brackets. */
  exact: string[];
  /** Entries whose term does not match but whose explanation uses the words. */
  inText: string[];
}

/** A match in the middle of a word ("training" in "pretraining") counts once this many letters are typed: fewer match almost anything. */
const INSIDE_FROM = 3;

const ACCENTS = /\p{M}+/gu;
const APOSTROPHES = /['’ʼ]/g;
const NOT_LETTERS_OR_DIGITS = /[^\p{L}\p{N}]+/gu;

/**
 * The words of a piece of text as the search compares them: lower case, without accents, and with hyphens,
 * brackets and every other mark read as a space. "Mixture-of-experts (MoE)" gives mixture, of, experts, moe.
 */
export function searchWords(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(ACCENTS, '')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(NOT_LETTERS_OR_DIGITS, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

const BRACKETED = /\(([^)]*)\)/g;

const spaced = (words: string[]): string => ` ${words.join(' ')} `;
const closedUp = (text: string): string => searchWords(text).join('');

export function prepareSearch(entries: readonly SearchText[]): SearchEntry[] {
  return entries.map(({ id, term, text }) => {
    const words = searchWords(term);
    const names = [words.join(''), closedUp(term.replace(BRACKETED, ' ')), ...[...term.matchAll(BRACKETED)].map((found) => closedUp(found[1]!))];
    return {
      id,
      term: spaced(words),
      runs: words.map((_, from) => words.slice(from).join('')),
      names: [...new Set(names)].filter(Boolean),
      text: spaced(searchWords(text)),
    };
  });
}

/** Whether a word of `haystack` starts with `word`. A plural finds its singular ("caches" finds "cache") when that is a whole word. */
function startsWord(haystack: string, word: string): boolean {
  if (haystack.includes(` ${word}`)) return true;
  return word.length > INSIDE_FROM && word.endsWith('s') && haystack.includes(` ${word.slice(0, -1)} `);
}

const NAMED = 0;
const TERM_BEGINS = 1;
const TERM_WORD_BEGINS = 2;
const INSIDE_TERM = 3;
const IN_TEXT = 4;

/** How well an entry answers the search, lowest best, or null when it does not. */
function rank(entry: SearchEntry, words: string[], run: string): number | null {
  if (entry.names.includes(run)) return NAMED;
  if (entry.runs[0]?.startsWith(run)) return TERM_BEGINS;
  if (words.every((word) => startsWord(entry.term, word)) || entry.runs.some((rest) => rest.startsWith(run))) return TERM_WORD_BEGINS;

  const inTerm = (word: string) => startsWord(entry.term, word) || (word.length >= INSIDE_FROM && entry.term.includes(word));
  if (words.every(inTerm)) return INSIDE_TERM;
  if (words.every((word) => inTerm(word) || startsWord(entry.text, word))) return IN_TEXT;
  return null;
}

/**
 * Finds the entries that answer what the reader typed. Every word typed has to be found, as the start of a word
 * in the term or in the explanation; in the term it may also sit inside a word. Case, accents and the difference
 * between a hyphen and a space are ignored. Returns null when there is nothing to search for (nothing typed, or only
 * spaces and punctuation), which is different from a search that found nothing.
 */
export function searchGlossary(entries: readonly SearchEntry[], query: string): SearchMatches | null {
  const words = searchWords(query);
  if (words.length === 0) return null;
  const run = words.join('');

  const ranked: string[][] = [[], [], [], [], []];
  for (const entry of entries) {
    const found = rank(entry, words, run);
    if (found !== null) ranked[found]!.push(entry.id);
  }
  return {
    inTerm: [...ranked[NAMED]!, ...ranked[TERM_BEGINS]!, ...ranked[TERM_WORD_BEGINS]!, ...ranked[INSIDE_TERM]!],
    exact: ranked[NAMED]!,
    inText: ranked[IN_TEXT]!,
  };
}
