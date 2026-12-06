import Link from 'next/link';
import { fullDate } from '@/lib/format';
import { originHref, type Term } from '@/lib/terms';
import { smartQuotes } from '@/lib/typography';
import { Inline } from './Prose';

/** The page a note is read on, which decides how it points back to where the term was first explained. */
export interface NotePage {
  date: string;
  part: 'briefing' | 'deep-dive';
}

/**
 * Where the reader met the term before, as the last line of its note. It is a `dd` of its own beside the
 * explanation, so it starts a new line whatever the stylesheet does, and is never read as part of the explanation.
 */
function Origin({ term, page }: { term: Term; page: NotePage }) {
  const href = originHref(term, page);
  if (!href || !term.origin) return null;
  const { date, story } = term.origin;

  // The link is the area a finger hits, taller than the line; the span inside it is what is seen. See `.note__link` in story.css.
  if (date !== page.date) {
    return (
      <dd className="note__origin">
        First explained on{' '}
        <Link className="note__link" href={href}>
          <span className="note__link-words">{fullDate(date)}</span>
        </Link>
        .
      </dd>
    );
  }
  return (
    <dd className="note__origin">
      Explained in{' '}
      {page.part === 'briefing' ? (
        // A plain link, so that the browser reports the move to the mark it points at and that mark opens its note.
        <a className="note__link" href={href}>
          <span className="note__link-words">story {story}</span>
        </a>
      ) : (
        <Link className="note__link" href={href}>
          <span className="note__link-words">story {story} of the briefing</span>
        </Link>
      )}
      .
    </dd>
  );
}

interface NoteProps {
  term: Term;
  page: NotePage;
  /** The id other pages link to, when this entry is where the page explains the term. */
  id?: string;
}

/**
 * One concept explained for a reader who codes but is not an ML specialist: the term, then the explanation.
 * The highlighter is kept for a term that is new to the reader. Goes inside a `dl`.
 */
export function Note({ term, page, id }: NoteProps) {
  const name = smartQuotes(term.term);
  return (
    <div className="note" id={id}>
      <dt className="note__term">{term.origin ? name : <mark>{name}</mark>}</dt>
      <dd className="note__text">
        <Inline text={term.explanation} />
      </dd>
      {/* A space in the markup too, so that the two never run together where the text is read without its layout. */}{' '}
      <Origin term={term} page={page} />
    </div>
  );
}

interface TermListProps {
  terms: readonly Term[];
  page: NotePage;
  /** Which entries carry the id other pages link to. A term that is marked in the text carries it there instead. */
  linked?: (term: Term) => boolean;
}

/** A list of concepts with their explanations. */
export function TermList({ terms, page, linked }: TermListProps) {
  if (terms.length === 0) return null;
  return (
    <dl className="notes">
      {terms.map((term) => (
        <Note key={term.id} term={term} page={page} id={linked?.(term) ? term.id : undefined} />
      ))}
    </dl>
  );
}
