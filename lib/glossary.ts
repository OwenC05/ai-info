import type { Edition } from '../pipeline/edition';
import { glossaryKey, type Concept } from '../pipeline/lib/glossary';

export { glossaryKey, type Concept };

/** A concept together with where it was explained. */
export interface GlossaryEntry extends Concept {
  /** The edition that explained it. */
  date: string;
  /** The story that explained it, counted from 1, or null when it was the deep dive. */
  story: number | null;
}

type Explains = Pick<Edition, 'date' | 'stories' | 'deepDive'>;

/**
 * The id a concept carries in a page, so that other pages can link straight to it:
 * `/glossary#term-kv-cache`, `/e/2026-12-05#term-kv-cache`, `/e/2026-12-05/deep-dive#term-ablation`.
 */
export const termId = (term: string): string => `term-${glossaryKey(term).replace(/ /g, '-')}`;

/** Concepts the reader has met, keyed by `glossaryKey(term)`. */
export type KnownTerms = ReadonlyMap<string, GlossaryEntry>;

/** Every concept an edition explains, in reading order. */
export function explanationsIn(edition: Explains): GlossaryEntry[] {
  return [
    ...edition.stories.flatMap((story, index) => story.background.map((concept) => ({ ...concept, date: edition.date, story: index + 1 }))),
    ...edition.deepDive.background.map((concept) => ({ ...concept, date: edition.date, story: null })),
  ];
}

/** The first explanation of every concept across the editions given, keyed by `glossaryKey(term)`. */
export function firstExplanations(editions: Explains[]): Map<string, GlossaryEntry> {
  const first = new Map<string, GlossaryEntry>();
  for (const edition of [...editions].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const entry of explanationsIn(edition)) {
      const key = glossaryKey(entry.term);
      if (!first.has(key)) first.set(key, entry);
    }
  }
  return first;
}

/** Every concept the editions have explained, each with its first explanation, A to Z. */
export function buildGlossary(editions: Explains[]): GlossaryEntry[] {
  return [...firstExplanations(editions).values()].sort((a, b) => a.term.localeCompare(b.term, 'en', { sensitivity: 'base' }));
}

/** What the reader has already met: concepts explained in an edition before `date`, keyed by `glossaryKey(term)`. */
export function explainedBefore(editions: Explains[], date: string): Map<string, GlossaryEntry> {
  return firstExplanations(editions.filter((edition) => edition.date < date));
}
