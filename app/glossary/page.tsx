import type { Metadata } from 'next';
import { GlossaryBrowser, type GlossaryLetter } from '@/components/GlossaryBrowser';
import { GlossaryEntry } from '@/components/GlossaryEntry';
import { allEditions } from '@/lib/editions';
import { plural, year } from '@/lib/format';
import { buildGlossary, termId } from '@/lib/glossary';
import { groupByLetter, letterId } from '@/lib/glossary-list';
import { smartQuotes } from '@/lib/typography';

export const metadata: Metadata = { title: 'Glossary' };

export default async function GlossaryPage() {
  const editions = await allEditions();
  const entries = buildGlossary(editions);
  // "This year" is the year of the newest edition, not of the day the page is opened: the page is built once.
  const currentYear = year(editions.map((edition) => edition.date).sort().at(-1) ?? '');

  const letters: GlossaryLetter[] = groupByLetter(entries).map((group) => ({
    letter: group.letter,
    id: letterId(group.letter),
    items: group.entries.map((entry) => ({
      id: termId(entry.term),
      term: smartQuotes(entry.term),
      body: <GlossaryEntry entry={entry} currentYear={currentYear} />,
    })),
  }));

  return (
    <main className="page" id="content">
      <h1 className="page-title">Glossary</h1>
      {entries.length === 0 ? (
        <p className="page-lede">No concepts yet. Each one a briefing explains is kept here, A to Z, with the day it was first explained.</p>
      ) : (
        <>
          <p className="page-lede">
            {entries.length}&nbsp;{plural(entries.length, 'concept')} explained so far.
          </p>
          <GlossaryBrowser letters={letters} />
        </>
      )}
    </main>
  );
}
