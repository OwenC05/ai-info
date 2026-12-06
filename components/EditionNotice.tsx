'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { editionNotice, newestAfterCheck, newestFrom, noticeText, savedCopyFrom, type SavedCopy } from '@/lib/edition-day';
import { smartQuotes } from '@/lib/typography';
import { usePublishedHeight } from './ReadingMeasure';

/** What the browser knows about how current the page is. */
interface Facts {
  /** When this was last looked at. */
  now: Date;
  /** The newest edition the server has. Undefined until it answers, and when it cannot be reached. */
  newest: string | null | undefined;
  /** Set when the service worker answered with the copy saved on this device. */
  saved: SavedCopy | null;
}

/** Asks the server for its newest edition, past every cache. Undefined when there is no answer. */
async function askServer(): Promise<string | null | undefined> {
  try {
    const response = await fetch('/latest.json', { cache: 'no-store' });
    return response.ok ? newestFrom(await response.json()) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tells the reader when what they are looking at is not today's edition: the page is a saved copy, a newer
 * edition has come out since the page was loaded, or today's is late. One line, and nothing when all is well.
 * `latest` is the date of the newest edition this copy of the app was built with, or null if there is none.
 */
export function EditionNotice({ latest }: { latest: string | null }) {
  const home = usePathname() === '/';
  const [facts, setFacts] = useState<Facts | null>(null);

  useEffect(() => {
    let stopped = false;
    // The service worker marks a page it answered from its saved copy (see public/sw.js).
    const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const saved = savedCopyFrom(load?.serverTiming);
    // A saved copy is worth saying at once, without waiting for a network that may never answer.
    setFacts({ now: new Date(), newest: undefined, saved });

    const check = async () => {
      const answer = await askServer();
      if (!stopped) setFacts((before) => ({ now: new Date(), newest: newestAfterCheck(before?.newest, answer, latest), saved }));
    };
    // A page left open overnight, or an app brought back from the background, is looked at again.
    const onReturn = () => {
      if (document.visibilityState === 'visible') void check();
    };
    void check();
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', onReturn);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', onReturn);
    };
  }, [latest]);

  const notice = facts && editionNotice({ ...facts, built: latest, home });
  // A new edition matters wherever the reader is in the page, so that line stays on screen, above the reading bar.
  const pinned = notice?.kind === 'new';
  const region = usePublishedHeight<HTMLDivElement>('--reading-bar-top', pinned);

  return (
    // The region is always here, empty, so that a screen reader says the line when it arrives.
    <div ref={region} className={`edition-notice${pinned ? ' edition-notice--pinned' : ''}`} role="status">
      {notice && (
        <p className="edition-notice__line">
          <span>{smartQuotes(noticeText(notice, facts.now))}</span>
          {notice.kind === 'new' && (
            // A plain link, for a full load: this copy of the app was built before the new edition existed.
            <a className="edition-notice__link" href="/">
              Read it
            </a>
          )}
        </p>
      )}
    </div>
  );
}
