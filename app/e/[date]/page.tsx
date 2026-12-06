import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EditionView } from '@/components/EditionView';
import { allEditions, editionDates, getEdition, previousEdition } from '@/lib/editions';
import { explainedBefore } from '@/lib/glossary';
import { fullDate, year } from '@/lib/format';

type Props = { params: Promise<{ date: string }> };

// Only dates that have an edition exist; anything else is a 404.
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await editionDates()).map((date) => ({ date }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date } = await params;
  const edition = await getEdition(date);
  return edition ? { title: `${fullDate(edition.date)} ${year(edition.date)}`, description: edition.intro } : {};
}

export default async function EditionPage({ params }: Props) {
  const { date } = await params;
  const [edition, dates, editions, previous] = await Promise.all([getEdition(date), editionDates(), allEditions(), previousEdition(date)]);
  if (!edition) notFound();
  return <EditionView edition={edition} isLatest={dates[0] === edition.date} known={explainedBefore(editions, edition.date)} previous={previous} />;
}
