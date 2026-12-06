import type { Edition } from '../pipeline/edition';
import { dayAndMonth, deepDivePath, editionPath, weekday } from './format';
import { explanationsIn, glossaryKey, termId, type GlossaryEntry } from './glossary';

/** A question about an earlier edition, for the reader to answer in their head before looking. */
export interface RecallQuestion {
  question: string;
  answer: string;
  /** Where the answer was explained, when the question was made from a concept rather than written for the edition. */
  explained?: { href: string; story: number | null };
}

type Asked = Pick<Edition, 'date' | 'stories' | 'deepDive' | 'recall'>;

/** The most questions to ask in one morning. More than this stops being a warm-up. */
const MOST_WRITTEN = 4;
const MOST_FROM_CONCEPTS = 3;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * Up to three concepts to ask about, spread across the edition rather than all taken from its first story:
 * one from the deep dive, then one per story with the most important story first. They come back in reading order.
 */
function conceptsToAsk(edition: Asked): GlossaryEntry[] {
  const seen = new Set<string>();
  // A concept explained in a story and again in the deep dive is asked about once, where it came first.
  const once = explanationsIn(edition).filter((entry) => {
    const key = glossaryKey(entry.term);
    if (seen.has(key) || entry.explanation.trim() === '') return false;
    seen.add(key);
    return true;
  });
  const fromDive = once.filter((entry) => entry.story === null);
  const perStory = [...new Set(once.map((entry) => entry.story))]
    .filter((story) => story !== null)
    .map((story) => once.filter((entry) => entry.story === story));
  const rounds = Math.max(0, ...perStory.map((concepts) => concepts.length));

  const preferred = [
    ...fromDive.slice(0, 1),
    // Each story's first concept, then each story's second, and so on.
    ...Array.from({ length: rounds }, (_, round) => perStory.flatMap((concepts) => concepts.slice(round, round + 1))).flat(),
    ...fromDive.slice(1),
  ];
  const chosen = new Set(preferred.slice(0, MOST_FROM_CONCEPTS));
  return once.filter((entry) => chosen.has(entry));
}

/**
 * The questions to ask about an edition at the top of the next one.
 *
 * An edition written with questions of its own gets those. An earlier edition has none, so its questions are made
 * from concepts it explained: "What is KV cache?", answered by the explanation, with the place it was explained.
 */
export function recallQuestions(edition: Asked): RecallQuestion[] {
  const written = (Array.isArray(edition.recall) ? edition.recall : [])
    .map((prompt) => ({ question: text(prompt?.question), answer: text(prompt?.answer) }))
    .filter((prompt) => prompt.question !== '' && prompt.answer !== '');
  if (written.length > 0) return written.slice(0, MOST_WRITTEN);

  return conceptsToAsk(edition).map((entry) => ({
    question: `What is ${entry.term}?`,
    answer: entry.explanation.trim(),
    explained: {
      href: `${entry.story === null ? deepDivePath(entry.date) : editionPath(entry.date)}#${termId(entry.term)}`,
      story: entry.story,
    },
  }));
}

const DAY = 86_400_000;
const daysBetween = (earlier: string, later: string): number => Math.round((Date.parse(`${later}T12:00:00Z`) - Date.parse(`${earlier}T12:00:00Z`)) / DAY);

/** A weekday names one day only while the edition is less than a week old. */
const withinTheWeek = (earlier: string, from: string): boolean => {
  const days = daysBetween(earlier, from);
  return days >= 1 && days <= 6;
};

/**
 * What to call an earlier edition from a later one: "Friday's edition" while the weekday can only mean one day,
 * "the edition of 25 November" once it is a week old or more.
 */
export function earlierEditionName(earlier: string, from: string): string {
  return withinTheWeek(earlier, from) ? `${weekday(earlier)}'s edition` : `the edition of ${dayAndMonth(earlier)}`;
}

/**
 * The words on the link from an answer to where it was explained. They name the day, because "story 2" under
 * today's date would be taken for today's story 2.
 */
export function explainedWhere(story: number | null, earlier: string, from: string): string {
  if (withinTheWeek(earlier, from)) return `Explained in ${weekday(earlier)}'s ${story === null ? 'deep dive' : `story ${story}`}`;
  return `Explained in ${story === null ? 'the deep dive' : `story ${story}`} of ${dayAndMonth(earlier).replace(' ', ' ')}`;
}
