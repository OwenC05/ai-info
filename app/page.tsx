import { EditionView } from '@/components/EditionView';
import { allEditions, latestEdition, previousEdition } from '@/lib/editions';
import { explainedBefore } from '@/lib/glossary';

export default async function Home() {
  const edition = await latestEdition();
  if (!edition) {
    return (
      <main className="page" id="content">
        <h1 className="page-title">No edition yet</h1>
        <p className="page-lede">
          Write the first one with <code>pnpm edition --publish</code>, then build the app again.
        </p>
      </main>
    );
  }
  const [editions, previous] = await Promise.all([allEditions(), previousEdition(edition.date)]);
  return <EditionView edition={edition} isLatest known={explainedBefore(editions, edition.date)} previous={previous} />;
}
