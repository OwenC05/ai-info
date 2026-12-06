import Link from 'next/link';
import { editionDates } from '@/lib/editions';
import { editionPath, weekday } from '@/lib/format';
import { explanationsIn, glossaryKey } from '@/lib/glossary';
import { quantity } from '@/lib/quantity';
import { smartQuotes } from '@/lib/typography';
import type { Edition } from '@/pipeline/edition';
import { EditionEndReading } from './EditionEndReading';

/**
 * The end of an edition, shown once the deep dive is read. It closes the edition the way the masthead opened it:
 * the day, then what it held. Then it says where the reader's own reading stands, and gives the ways on.
 */
export async function EditionEnd({ edition }: { edition: Edition }) {
  const stories = edition.stories.length;
  // A concept explained in a story and again in the deep dive is one concept.
  const concepts = new Set(explanationsIn(edition).map((entry) => glossaryKey(entry.term))).size;
  // The latest edition's briefing is at "/" as well as at its own address.
  const [latest] = await editionDates();
  const briefingPaths = [editionPath(edition.date), ...(latest === edition.date ? ['/'] : [])];

  return (
    <section className="end" aria-labelledby="end-title">
      <h2 className="end__title" id="end-title">
        {smartQuotes(`That's ${weekday(edition.date)}'s edition.`)}
      </h2>
      <p className="end__covered">
        {quantity(stories, 'story', 'stories')} and a deep dive.
        {concepts > 0 && (
          <>
            {' '}
            The {quantity(concepts, 'concept')} it explained {concepts === 1 ? 'is' : 'are'} in the <Link href="/glossary">glossary</Link>.
          </>
        )}
      </p>
      <EditionEndReading date={edition.date} stories={stories} briefingPaths={briefingPaths} />
    </section>
  );
}
