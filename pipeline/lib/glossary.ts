export interface Concept {
  term: string;
  explanation: string;
  /**
   * The exact words in the text where the concept first appears, so the reader app can mark that spot
   * and open the explanation there. Absent when the concept is not named in the text.
   */
  anchor?: string;
}

/** Single words with two spellings, British first. Only the whole word is changed, with or without a plural "s". */
const BRITISH_WORDS: Record<string, string> = {
  analogue: 'analog',
  artefact: 'artifact',
  catalogue: 'catalog',
  centre: 'center',
  centred: 'centered',
  defence: 'defense',
  dialogue: 'dialog',
  fibre: 'fiber',
  grey: 'gray',
  licence: 'license',
  offence: 'offense',
  programme: 'program',
};

/**
 * The British and American spellings of a word, folded to one of the two: [what to find, what to put there], applied
 * to a term in lower-case words. The writer is asked for British spelling but takes terms from American sources, and
 * without this "Annualised revenue" in one edition and "Annualized revenue" in the next were two glossary entries,
 * the second of them shown to the reader as new.
 *
 * Each rule changes only words that have two spellings. That keeps different terms apart, and it leaves the key of
 * every other term as it was, along with the page id the app builds from the key. So a rule folds in whichever
 * direction can be told from ordinary words, and where no pattern can tell, the words are listed.
 */
const SPELLINGS: [RegExp, string][] = [
  // -ize, -ized, -izer, -izing, -ization to -ise and so on: "annualized", "tokenization", "optimizer". Not the other
  // way round, because "noise", "precise" and "supervised" have the same ending and one spelling. Three letters must
  // come first, which passes over "size", "prize" and "seize", and the words built on "size" are named.
  [/\b(?!(?:re|up|down|out|over|under|super|cap|mid)siz)([a-z]{3,})iz(e[drs]?|ers|ing|ations?|ational|abl[ey]|ability)\b/g, '$1is$2'],
  // -lyze to -lyse: "analyze", "catalyzed".
  [/\b([a-z]+l)yz(e[drs]?|ers|ing)\b/g, '$1ys$2'],
  // -our to -or, in the words that have both: "behaviour", "colour", "nearest neighbours". A rule for every "our"
  // would make "four" into "for" and would change "hour", "contour" and "Fourier".
  [/(armo|behavio|cando|clamo|colo|demeano|endeavo|favo|fervo|flavo|harbo|hono|humo|labo|neighbo|odo|parlo|ranco|rigo|rumo|savio|savo|splendo|succo|tumo|valo|vapo|vigo)ur/g, '$1r'],
  // A doubled l before an ending, in the verbs that have both: "modelling", "labelled", "signalling". A rule for
  // every "ll" would make "polling" into "poling" and "filling" into "filing".
  [/(cancel|channel|dial|equal|fuel|funnel|label|level|marshal|model|panel|signal|total|travel|trial|tunnel)l(ed|ing|ers?)\b/g, '$1$2'],
  ...Object.entries(BRITISH_WORDS).map(([british, american]): [RegExp, string] => [new RegExp(`\\b${british}(s?)\\b`, 'g'), `${american}$1`]),
];

/**
 * "Mixture of experts (MoE)" and "Mixture-of-experts" are the same glossary entry, and so are "Annualised revenue"
 * and "Annualized revenue" (see `SPELLINGS`).
 */
export const glossaryKey = (term: string): string =>
  SPELLINGS.reduce(
    (words, [spelling, folded]) => words.replace(spelling, folded),
    term
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim(),
  ).replace(/s$/, '');

/** Keeps the first explanation of each concept, in the order given. */
export function mergeConcepts<T extends Concept>(concepts: T[]): T[] {
  const seen = new Set<string>();
  return concepts.filter(({ term }) => {
    const key = glossaryKey(term);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
