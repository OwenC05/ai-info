import type { Edition } from '../pipeline/edition';
import { glossaryKey, termId, type Concept, type KnownTerms } from './glossary';
import { deepDivePath, editionPath } from './format';

/*
  Where each concept is marked in the text that uses it, and whether the reader has met it before.
  Everything here works on plain strings, so it can be tested without rendering a page.
*/

/** A run of text in reading order. Terms are never marked where `markable` is false: inside code, links and headings. */
export interface TextRun {
  text: string;
  markable: boolean;
}

/** What is looked for: the concept's name, and the exact words the writer said it first appears as, if any. */
export type Markable = Pick<Concept, 'term' | 'anchor'>;

/** Where one concept is marked: characters `start` to `end` of run number `run`. */
export interface TermMark {
  /** Which of the concepts given this is, counted from 0. */
  concept: number;
  run: number;
  start: number;
  end: number;
}

interface Span {
  start: number;
  end: number;
}

const WORD_CHARACTER = /[\p{L}\p{N}_]/u;
const NOT_AFTER_A_WORD = '(?<![\\p{L}\\p{N}_])';
const NOT_BEFORE_A_WORD = '(?![\\p{L}\\p{N}_])';
/** "Mixture of experts", "mixture-of-experts" and a line break between the words are all the same phrase. */
const WORD_GAP = /[\s‐‑-]+/;
const WORD_GAP_PATTERN = '[\\s\\u2010\\u2011-]+';
const BRACKETED = /\(([^)]*)\)/g;

const escapePattern = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

/**
 * A phrase as a pattern that only matches whole words: "RL" is not found inside "URL".
 * The one thing allowed after it is a plural ending, which becomes part of the match, so that "material weakness"
 * marks all of "material weaknesses". The glossary treats a plural as the same entry too.
 */
function wholeWords(words: string[], gap: string, flags: string): RegExp | null {
  if (words.length === 0) return null;
  const first = words[0]!;
  const last = words.at(-1)!;
  const before = WORD_CHARACTER.test(first[0]!) ? NOT_AFTER_A_WORD : '';
  const plural = /\p{L}/u.test(last.at(-1)!) ? '(?:e?s)?' : '';
  const after = WORD_CHARACTER.test(last.at(-1)!) ? `${plural}${NOT_BEFORE_A_WORD}` : '';
  return new RegExp(`${before}${words.map(escapePattern).join(gap)}${after}`, flags);
}

/** The writer's anchor: those exact words, in that case. Only the spacing between them may differ. */
const anchorPattern = (anchor: string): RegExp | null => wholeWords(anchor.trim().split(/\s+/).filter(Boolean), '\\s+', 'gu');

/**
 * The ways a concept's name may be written in running text: as written, without its bracketed part, and
 * the bracketed part alone. "Mixture of experts (MoE)" gives "mixture of experts (MoE)", "mixture of experts"
 * and "MoE".
 *
 * Case is ignored, except for a bracketed form written with capitals. That is an abbreviation, and capitals are
 * all that tell it from a word: "Information technology (IT)" must not mark every "it".
 */
export function termPatterns(term: string): RegExp[] {
  const forms: { phrase: string; exactCase: boolean }[] = [
    { phrase: term, exactCase: false },
    { phrase: term.replace(BRACKETED, ' '), exactCase: false },
    ...[...term.matchAll(BRACKETED)].map((match) => ({ phrase: match[1]!, exactCase: /\p{Lu}/u.test(match[1]!) })),
  ];
  const patterns = new Map<string, RegExp>();
  for (const { phrase, exactCase } of forms) {
    const pattern = wholeWords(phrase.trim().split(WORD_GAP).filter(Boolean), WORD_GAP_PATTERN, exactCase ? 'gu' : 'giu');
    if (pattern) patterns.set(`${pattern.source}/${pattern.flags}`, pattern);
  }
  return [...patterns.values()];
}

const overlaps = (a: Span, b: Span): boolean => a.start < b.end && b.start < a.end;

/**
 * Decides where each concept is marked: once, at its first use.
 *
 * A concept is marked at its anchor when it has one and the text contains it. Otherwise at the first place the text
 * names it (see `termPatterns`). A use inside text that is not markable is passed over for the next one. Marks never
 * overlap: where two concepts want the same words, the longer phrase has them and the other moves to its next use.
 * A concept the text never names gets no mark. The marks come back in reading order.
 */
export function placeMarks(runs: readonly TextRun[], concepts: readonly Markable[]): TermMark[] {
  const full = runs.map((run) => run.text).join('');
  const starts: number[] = [];
  let length = 0;
  for (const run of runs) {
    starts.push(length);
    length += run.text.length;
  }

  /** The run a span lies wholly inside, if that run may be marked. A mark cannot straddle a link or bold text. */
  const runOf = (span: Span): number => {
    const index = starts.findLastIndex((start) => start <= span.start);
    const run = runs[index];
    return run && run.markable && span.end <= starts[index]! + run.text.length ? index : -1;
  };

  const usesOf = (patterns: (RegExp | null)[]): Span[] =>
    patterns
      .flatMap((pattern) => (pattern ? [...full.matchAll(pattern)] : []))
      .map((match) => ({ start: match.index, end: match.index + match[0].length }))
      .filter((span) => span.end > span.start && runOf(span) !== -1)
      // In reading order. Of two forms that start at the same place, the longer says more.
      .sort((a, b) => a.start - b.start || b.end - a.end);

  const wanted = concepts.map((concept) => ({
    anchor: concept.anchor?.trim() ? usesOf([anchorPattern(concept.anchor)]) : [],
    named: usesOf(termPatterns(concept.term)),
  }));

  const placed: (Span & { concept: number })[] = [];
  const isFree = (span: Span) => !placed.some((other) => overlaps(span, other));
  let waiting = concepts.map((_, index) => index);

  while (waiting.length > 0) {
    let best: (Span & { concept: number }) | undefined;
    const stillWaiting: number[] = [];
    for (const concept of waiting) {
      const { anchor, named } = wanted[concept]!;
      const span = anchor.find(isFree) ?? named.find(isFree);
      // No use of it is left: the text never names it, or other marks cover every place it does.
      if (!span) continue;
      stillWaiting.push(concept);
      const longer = best === undefined || span.end - span.start > best.end - best.start;
      const sameLengthButEarlier = best !== undefined && span.end - span.start === best.end - best.start && span.start < best.start;
      if (longer || sameLengthButEarlier) best = { ...span, concept };
    }
    if (!best) break;
    placed.push(best);
    const done = best.concept;
    waiting = stillWaiting.filter((concept) => concept !== done);
  }

  return placed
    .sort((a, b) => a.start - b.start)
    .map((span) => {
      const run = runOf(span);
      return { concept: span.concept, run, start: span.start - starts[run]!, end: span.end - starts[run]! };
    });
}

/** Where the reader met a concept before the place they are reading now. */
export interface TermOrigin {
  /** The edition that explained it. The same date as the page being read when it was an earlier part of this edition. */
  date: string;
  /** The story that explained it, counted from 1, or null when it was a deep dive. */
  story: number | null;
}

/** A concept as one story or deep dive uses it. */
export interface Term extends Concept {
  /** The id other pages link to: the same for a concept however it is written. */
  id: string;
  /** Where the reader met it before, or null when it is new to them. Only a new term gets the highlighter. */
  origin: TermOrigin | null;
  /**
   * This piece explains the concept itself, so the explanation is shown even if the text never names it.
   * False for a concept an earlier story of the same edition explained: that is marked only where the text names it.
   */
  listed: boolean;
  /** This is the first place in the page to explain the concept, so it is where the page's link to it lands. */
  anchored: boolean;
}

type Explains = Pick<Edition, 'date' | 'stories' | 'deepDive'>;

/** The first concept under each glossary entry, in the order given. */
function firstOfEach<T extends Concept>(concepts: readonly T[]): Map<string, T> {
  const first = new Map<string, T>();
  for (const concept of concepts) {
    const key = glossaryKey(concept.term);
    if (key && !first.has(key)) first.set(key, concept);
  }
  return first;
}

/** Every concept the stories before `position` explain, with the number of the first story to do so. */
function explainedByEarlierStories(edition: Explains, position: number): Map<string, Concept & { story: number }> {
  return firstOfEach(
    edition.stories.slice(0, position - 1).flatMap((story, index) => story.background.map((concept) => ({ ...concept, story: index + 1 }))),
  );
}

/**
 * The concepts to mark in story number `position`: the ones it explains, then any that an earlier story of the same
 * edition explained and this one might use again. `known` holds what earlier editions explained.
 */
export function storyTerms(edition: Explains, position: number, known: KnownTerms): Term[] {
  const story = edition.stories[position - 1];
  if (!story) return [];
  const own = firstOfEach(story.background);
  const earlier = explainedByEarlierStories(edition, position);

  const listed = [...own].map(([key, concept]): Term => {
    const before = known.get(key);
    const sameDay = earlier.get(key);
    return {
      ...concept,
      id: termId(concept.term),
      origin: before ? { date: before.date, story: before.story } : sameDay ? { date: edition.date, story: sameDay.story } : null,
      listed: true,
      anchored: !sameDay,
    };
  });

  const carriedOver = [...earlier]
    .filter(([key]) => !own.has(key))
    .map(
      ([, { story: explainedIn, term, explanation }]): Term => ({
        // The anchor is left behind: it names words in the earlier story's text, not in this one's.
        term,
        explanation,
        id: termId(term),
        origin: { date: edition.date, story: explainedIn },
        listed: false,
        anchored: false,
      }),
    );

  return [...listed, ...carriedOver];
}

/** The concepts the deep dive explains. The briefing of the same edition is read first, so its stories count as met. */
export function deepDiveTerms(edition: Explains, known: KnownTerms): Term[] {
  const stories = explainedByEarlierStories(edition, edition.stories.length + 1);
  return [...firstOfEach(edition.deepDive.background)].map(([key, concept]): Term => {
    const before = known.get(key);
    const sameDay = stories.get(key);
    return {
      ...concept,
      id: termId(concept.term),
      origin: before ? { date: before.date, story: before.story } : sameDay ? { date: edition.date, story: sameDay.story } : null,
      listed: true,
      anchored: true,
    };
  });
}

/** Where a note's "first explained" link leads, given the page it is read on. */
export function originHref(term: Pick<Term, 'id' | 'origin'>, page: { date: string; part: 'briefing' | 'deep-dive' }): string | null {
  const { origin, id } = term;
  if (!origin) return null;
  if (origin.story === null) return `${deepDivePath(origin.date)}#${id}`;
  // An earlier story on the page being read: stay on it.
  if (origin.date === page.date && page.part === 'briefing') return `#${id}`;
  return `${editionPath(origin.date)}#${id}`;
}
