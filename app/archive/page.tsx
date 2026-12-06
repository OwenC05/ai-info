import type { Metadata } from 'next';
import Link from 'next/link';
import { ArchiveMark } from '@/components/ArchiveMark';
import { allEditions } from '@/lib/editions';
import { dayAndMonth, deepDivePath, editionPath, monthAndYear, weekday } from '@/lib/format';
import { smartQuotes } from '@/lib/typography';
import type { Edition } from '@/pipeline/edition';

export const metadata: Metadata = { title: 'Archive' };

export default async function ArchivePage() {
  const editions = await allEditions();
  const months = new Map<string, Edition[]>();
  for (const edition of editions) {
    const month = monthAndYear(edition.date);
    months.set(month, [...(months.get(month) ?? []), edition]);
  }

  return (
    <main className="page" id="content">
      <h1 className="page-title">Archive</h1>
      {editions.length === 0 && <p className="page-lede">No editions yet. The first one will appear here.</p>}

      {[...months].map(([month, inMonth]) => (
        <section key={month} aria-label={month}>
          <h2 className="archive__month">{month}</h2>
          <ul className="archive__list">
            {inMonth.map((edition) => (
              // Two ways into an edition, each a link of its own: its briefing and its deep dive.
              <li className="archive__item" key={edition.date}>
                <Link className="archive__briefing" href={editionPath(edition.date)}>
                  <span className="archive__date">
                    {weekday(edition.date)} {dayAndMonth(edition.date)}
                  </span>
                  {/* After the date, so that where the two cannot share a line the mark has the next one. */}
                  <ArchiveMark date={edition.date} stories={edition.stories.length} />
                  <span className="archive__lead">{smartQuotes(edition.stories[0]?.headline ?? '')}</span>
                </Link>
                <Link className="archive__dive" href={deepDivePath(edition.date)}>
                  <span className="archive__dive-label">Deep dive:</span> {smartQuotes(edition.deepDive.title)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
