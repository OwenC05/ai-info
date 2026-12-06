import { dayAndMonth, deepDivePath, editionPath, weekday, year } from './format';
import { termId, type GlossaryEntry } from './glossary';

const NO_BREAK_SPACE = ' ';
const NUMBERS = '0–9';
const OTHER = 'Other';

/** The heading a term is filed under: its first letter without accents, "0–9" for a number, "Other" for anything else. */
export function indexLetter(term: string): string {
  const first = term.normalize('NFKD').match(/[\p{L}\p{N}]/u)?.[0] ?? '';
  if (/^\p{N}$/u.test(first)) return NUMBERS;
  const letter = first.toUpperCase();
  return /^[A-Z]$/.test(letter) ? letter : OTHER;
}

/** The id of a letter's heading on the glossary page, for the links that jump to it: "letter-a", "letter-0-9". */
export const letterId = (letter: string): string => `letter-${letter.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

const letterOrder = (letter: string): number => (letter === NUMBERS ? 0 : letter === OTHER ? 2 : 1);

export interface LetterGroup<T> {
  letter: string;
  entries: T[];
}

/** Entries filed under their letter: numbers first, then A to Z, then the rest. Entries keep the order they came in. */
export function groupByLetter<T extends { term: string }>(entries: readonly T[]): LetterGroup<T>[] {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const letter = indexLetter(entry.term);
    groups.set(letter, [...(groups.get(letter) ?? []), entry]);
  }
  return [...groups]
    .map(([letter, inLetter]) => ({ letter, entries: inLetter }))
    .sort((a, b) => letterOrder(a.letter) - letterOrder(b.letter) || a.letter.localeCompare(b.letter, 'en'));
}

/**
 * Where a concept was first explained, as the reader is told it: "First explained on Saturday 5 December, story 3"
 * or "…, in the deep dive". The year is added once the edition is from a year other than `currentYear` (the year of
 * the newest edition), because by then "5 December" alone could be either. The day stays with its month, and "story"
 * with its number, when the line wraps.
 */
export function originLabel(entry: Pick<GlossaryEntry, 'date' | 'story'>, currentYear: string): string {
  const day = dayAndMonth(entry.date).replaceAll(' ', NO_BREAK_SPACE);
  const when = year(entry.date) === currentYear ? day : `${day}${NO_BREAK_SPACE}${year(entry.date)}`;
  const where = entry.story === null ? 'in the deep dive' : `story${NO_BREAK_SPACE}${entry.story}`;
  return `First explained on ${weekday(entry.date)} ${when}, ${where}`;
}

/** The address of the place that explained a concept: the term itself, in the briefing or in the deep dive. */
export function originPath(entry: Pick<GlossaryEntry, 'term' | 'date' | 'story'>): string {
  const page = entry.story === null ? deepDivePath(entry.date) : editionPath(entry.date);
  return `${page}#${termId(entry.term)}`;
}
