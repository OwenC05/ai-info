import Link from 'next/link';
import type { GlossaryEntry as Entry } from '@/lib/glossary';
import { originLabel, originPath } from '@/lib/glossary-list';
import { Inline } from './Prose';

/**
 * What a glossary entry opens to: the explanation, and the way back to where it was first explained.
 * Rendered on the server, so the words are in the page before any script runs. `GlossaryBrowser` reads the text
 * of `.glossary__text` to search it.
 */
export function GlossaryEntry({ entry, currentYear }: { entry: Entry; currentYear: string }) {
  return (
    <div className="glossary__body">
      <p className="glossary__text">
        <Inline text={entry.explanation} />
      </p>
      <p className="glossary__origin">
        {/* A glossary has hundreds of these: fetching every edition they point at ahead of time would be waste. */}
        <Link className="glossary__origin-link" href={originPath(entry)} prefetch={false}>
          {originLabel(entry, currentYear)}
        </Link>
      </p>
    </div>
  );
}
