import { webLink } from '@/lib/format';
import { smartQuotes } from '@/lib/typography';
import type { EditionLink } from '@/pipeline/edition';

/** A discussion thread is linked for the reader; it was never something the writer was meant to read. */
const isDiscussion = (link: EditionLink) => link.name === 'Hacker News discussion';

/**
 * The title of the article, when the edition has one and it says more than the name does.
 * Several sources from one publication cannot be told apart by name alone.
 */
function titleOf(link: EditionLink): string | null {
  const title = link.title?.trim();
  if (!title || title.toLowerCase() === link.name.trim().toLowerCase()) return null;
  return title;
}

/** Where a story came from: one source to a row, each row big enough to tap. */
export function Sources({ links }: { links: EditionLink[] }) {
  if (links.length === 0) return null;
  const label = links.length === 1 ? 'Source' : 'Sources';

  return (
    <div className="sources">
      <p className="sources__label" aria-hidden="true">
        {label}
      </p>
      <ul className="sources__list" aria-label={label}>
        {links.map((link) => {
          const url = webLink(link.url);
          const title = titleOf(link);
          // One run of text, so that a long title wraps like a sentence and the row reads as one in a screen reader.
          const row = (
            <span className="sources__text">
              <span className="sources__name">{smartQuotes(link.name)}</span>
              {title && (
                <>
                  {' '}
                  <span className="sources__title">{smartQuotes(title)}</span>
                </>
              )}
              {/* The writer worked from a summary of this source and did not have the page itself. */}
              {!link.read && !isDiscussion(link) && (
                <>
                  {' '}
                  <span className="sources__note">(not read in full)</span>
                </>
              )}
            </span>
          );
          return (
            <li key={link.url}>
              {url ? (
                <a className="sources__row" href={url}>
                  {row}
                </a>
              ) : (
                <span className="sources__row">{row}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
