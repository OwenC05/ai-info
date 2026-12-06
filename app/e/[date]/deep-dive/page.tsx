import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Colophon } from '@/components/Colophon';
import { EditionEnd } from '@/components/EditionEnd';
import { TermList, type NotePage } from '@/components/Notes';
import { Sources } from '@/components/Sources';
import { TermMarking } from '@/components/TermMarking';
import { TermScope } from '@/components/TermNote';
import { allEditions, editionDates, getEdition } from '@/lib/editions';
import { editionPath, fullDate, plural } from '@/lib/format';
import { explainedBefore } from '@/lib/glossary';
import { deepDiveTerms } from '@/lib/terms';
import { smartQuotes } from '@/lib/typography';

type Props = { params: Promise<{ date: string }> };

export const dynamicParams = false;

export async function generateStaticParams() {
  return (await editionDates()).map((date) => ({ date }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date } = await params;
  const edition = await getEdition(date);
  return edition ? { title: smartQuotes(edition.deepDive.title), description: smartQuotes(edition.deepDive.standfirst) } : {};
}

export default async function DeepDivePage({ params }: Props) {
  const { date } = await params;
  const [edition, editions] = await Promise.all([getEdition(date), allEditions()]);
  if (!edition) notFound();
  const dive = edition.deepDive;
  const minutes = edition.minutes.deepDive;
  const page: NotePage = { date: edition.date, part: 'deep-dive' };

  // Concepts explained in editions before this one. The briefing of this edition comes before its deep dive too.
  const terms = deepDiveTerms(edition, explainedBefore(editions, edition.date));
  // The article is rendered here, not in the markup below, so that the list of terms knows which ones it named.
  const marking = new TermMarking(terms, 'dive', page, true);
  const article = marking.article(dive.body);

  return (
    <main className="page" id="content" data-edition={edition.date} data-part="deep-dive">
      <header className="dive-head">
        <p className="dive-head__context">
          Deep dive for <Link href={editionPath(edition.date)}>{fullDate(edition.date)}</Link>, {minutes}
          {' '}
          {plural(minutes, 'minute')}
        </p>
        <h1 className="dive-head__title">{smartQuotes(dive.title)}</h1>
        <p className="dive-head__standfirst">{smartQuotes(dive.standfirst)}</p>
      </header>

      <div className="dive-body" data-reading="deep-dive">
        <TermScope>{article}</TermScope>
      </div>

      {dive.takeaways.length > 0 && (
        <section className="remember" aria-labelledby="remember-title">
          <h2 className="section-title" id="remember-title">
            To remember
          </h2>
          <ol className="remember__list">
            {dive.takeaways.map((takeaway) => (
              <li className="remember__item" key={takeaway}>
                {smartQuotes(takeaway)}
              </li>
            ))}
          </ol>
        </section>
      )}

      {terms.length > 0 && (
        <section className="terms" aria-labelledby="terms-title">
          <h2 className="section-title" id="terms-title">
            Terms from this piece
          </h2>
          {/* A term the article names is linked to at its mark. One it never names is linked to here. */}
          <TermList terms={terms} page={page} linked={(term) => !marking.marked.includes(term)} />
        </section>
      )}

      <Sources links={dive.sources} />

      <EditionEnd edition={edition} />
      <Colophon edition={edition} />
    </main>
  );
}
