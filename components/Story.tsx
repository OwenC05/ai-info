import type { KnownTerms } from '@/lib/glossary';
import { storyTerms } from '@/lib/terms';
import { smartQuotes } from '@/lib/typography';
import type { Edition } from '@/pipeline/edition';
import { TermList, type NotePage } from './Notes';
import { Sources } from './Sources';
import { TermMarking } from './TermMarking';
import { TermScope } from './TermNote';

export const storyAnchor = (position: number): string => `story-${position}`;

interface StoryProps {
  edition: Edition;
  /** Which story of the edition this is, counted from 1. */
  position: number;
  /** Concepts explained in editions before this one. */
  known: KnownTerms;
}

export function Story({ edition, position, known }: StoryProps) {
  const story = edition.stories[position - 1];
  if (!story) return null;
  const total = edition.stories.length;
  const page: NotePage = { date: edition.date, part: 'briefing' };

  // Reading order decides which use of a term is the first, so the text is rendered in that order before it is laid out.
  const marking = new TermMarking(storyTerms(edition, position, known), storyAnchor(position), page);
  const whatHappened = marking.prose(story.whatHappened);
  const whyItMatters = marking.inline(story.whyItMatters);
  const caveat = story.caveat ? marking.inline(story.caveat) : null;
  const { marked, unnamed } = marking;

  return (
    <article className="story" id={storyAnchor(position)} data-story={position}>
      <TermScope>
        <header className="story__head">
          <p className="story__count">
            {position} of {total}
          </p>
          <h2 className="story__headline">{smartQuotes(story.headline)}</h2>
        </header>

        <div className="story__body">
          {whatHappened}
          <p className="story__why">
            <strong className="lead-in">Why it matters.</strong> {whyItMatters.text}
          </p>
          {whyItMatters.notes}
          {caveat && (
            <>
              <p className="story__caveat">
                <strong className="lead-in">Caveat.</strong> {caveat.text}
              </p>
              {caveat.notes}
            </>
          )}
        </div>

        {/*
          On a phone a marked term's note opens after its paragraph, so only the concepts the text never names are
          listed here. On a wide screen this is the margin, and every note of the story is in it.
        */}
        {marked.length + unnamed.length > 0 && (
          <aside className={`story__notes${unnamed.length === 0 ? ' story__notes--margin-only' : ''}`} aria-label="Background">
            {marked.map((term) => marking.note(term, 'margin'))}
            {unnamed.length > 0 && (
              <>
                <p className="story__label" aria-hidden="true">
                  Background
                </p>
                <TermList terms={unnamed} page={page} linked={(term) => term.anchored} />
              </>
            )}
          </aside>
        )}

        <footer className="story__foot">
          <Sources links={story.sources} />
        </footer>
      </TermScope>
    </article>
  );
}
