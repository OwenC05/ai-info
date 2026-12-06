import Link from 'next/link';
import { quantity } from '@/lib/quantity';
import { earlierEditionName, explainedWhere, recallQuestions } from '@/lib/recall';
import { smartQuotes } from '@/lib/typography';
import type { Edition } from '@/pipeline/edition';
import { Inline } from './Prose';

/**
 * Questions on the edition before this one, so that the morning starts by recalling something from the last.
 * Closed to begin with, so it never pushes the day's headlines down. It opens, and each answer shows, with the
 * browser's own disclosure elements: no script, and the answers are in the page for reading offline.
 */
export function RecallQuestions({ previous, date }: { previous: Edition; date: string }) {
  const questions = recallQuestions(previous);
  if (questions.length === 0) return null;

  return (
    <details className="recall">
      <summary className="recall__summary">
        <span className="recall__title">{smartQuotes(`${quantity(questions.length, 'question')} on ${earlierEditionName(previous.date, date)}`)}</span>
        <Toggle show="Show" />
      </summary>
      <p className="recall__hint">Answer in your head, then tap the question to check.</p>
      <ol className="recall__list">
        {questions.map(({ question, answer, explained }) => (
          <li className="recall__item" key={question}>
            <details className="recall__one">
              <summary className="recall__question">
                <span>{smartQuotes(question)}</span>
                <Toggle show="Answer" />
              </summary>
              <div className="recall__answer">
                <p>
                  <Inline text={answer} />
                </p>
                {explained && (
                  <Link className="recall__where" href={explained.href}>
                    {smartQuotes(explainedWhere(explained.story, previous.date, date))}
                  </Link>
                )}
              </div>
            </details>
          </li>
        ))}
      </ol>
    </details>
  );
}

/**
 * What a tap on the row will do, in a word. The stylesheet shows the one that applies. A screen reader already
 * announces a disclosure as collapsed or expanded, so it does not need the word as well.
 */
function Toggle({ show }: { show: string }) {
  return (
    <span className="recall__toggle" aria-hidden="true">
      <span className="recall__show">{show}</span>
      <span className="recall__hide">Hide</span>
    </span>
  );
}
