import Link from 'next/link';
import { dayAndMonth, deepDivePath, webLink, weekday, year } from '@/lib/format';
import type { KnownTerms } from '@/lib/glossary';
import { introOpening } from '@/lib/intro';
import { quantity } from '@/lib/quantity';
import { smartQuotes } from '@/lib/typography';
import type { Edition } from '@/pipeline/edition';
import { Colophon } from './Colophon';
import { Prose } from './Prose';
import { RecallQuestions } from './RecallQuestions';
import { ResumeLink } from './ResumeLink';
import { Story } from './Story';

interface EditionViewProps {
  edition: Edition;
  /** No newer edition exists. */
  isLatest: boolean;
  /** Concepts explained in editions before this one. */
  known: KnownTerms;
  /** The edition published before this one, if there is one. */
  previous: Edition | null;
}

/**
 * One day's briefing. The first screen says which day it is, how long it takes and what is in it. Then come
 * questions on the edition before, the stories in order of importance, the extra links, and last the way on to
 * the deep dive, so that the page ends on where to go next.
 */
export function EditionView({ edition, isLatest, known, previous }: EditionViewProps) {
  const { stories, deepDive, minutes } = edition;
  const total = minutes.briefing + minutes.deepDive;

  return (
    <main className="page" id="content" data-edition={edition.date} data-part="briefing">
      <header className="masthead">
        {/* One line where it fits. At a large text size the day and month go to a second line together. */}
        <h1 className="masthead__date">
          {weekday(edition.date)} <span className="masthead__day">{dayAndMonth(edition.date)}</span>
        </h1>
        <p className="masthead__meta">
          {!isLatest && `${year(edition.date)}. `}
          {quantity(total, 'minute')}: {quantity(stories.length, 'story', 'stories')}, then a deep dive.
          {!isLatest && (
            <Link className="masthead__latest" href="/">
              Read the latest edition
            </Link>
          )}
        </p>
        <ResumeLink date={edition.date} stories={stories.length} />
      </header>

      {/* Early editions have an intro that repeats the headlines listed under it. Only its opening is shown. */}
      <Prose className="intro" text={introOpening(edition.intro)} />

      <nav className="contents" id="contents" aria-label="In this edition">
        <ol className="contents__list">
          {stories.map((story, index) => (
            <li className="contents__item" key={story.headline}>
              <a className="contents__link" href={`#story-${index + 1}`}>
                {smartQuotes(story.headline)}
              </a>
            </li>
          ))}
        </ol>
        <p className="contents__dive">
          <Link className="contents__link" href={deepDivePath(edition.date)}>
            <span className="contents__title">{smartQuotes(deepDive.title)}</span>
            <span className="contents__note">Deep dive, {quantity(minutes.deepDive, 'minute')}</span>
          </Link>
        </p>
      </nav>

      {previous && <RecallQuestions previous={previous} date={edition.date} />}

      <div className="stories" data-reading="briefing">
        {stories.map((story, index) => (
          <Story key={story.headline} edition={edition} position={index + 1} known={known} />
        ))}
      </div>

      {edition.alsoNotable.length > 0 && (
        <section className="also" aria-labelledby="also-title">
          <h2 className="section-title" id="also-title">
            Also worth knowing
          </h2>
          <ul className="also__list">
            {edition.alsoNotable.map((item) => {
              const url = webLink(item.url);
              const title = smartQuotes(item.title);
              return (
                <li key={item.url}>
                  {url ? (
                    <a className="also__title" href={url}>
                      {title}
                    </a>
                  ) : (
                    <span className="also__title">{title}</span>
                  )}
                  <p className="also__note">
                    {smartQuotes(item.note)} <span className="also__source">{item.source}</span>
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* The last thing before the small print is the way on, so the page never ends with nowhere to go. */}
      <Link className="next" href={deepDivePath(edition.date)}>
        <span className="next__label">Next, the deep dive</span>
        <span className="next__title">{smartQuotes(deepDive.title)}</span>
        <span className="next__time">{quantity(minutes.deepDive, 'minute')}</span>
      </Link>

      <Colophon edition={edition} />
    </main>
  );
}
