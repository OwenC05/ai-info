'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { editionPath } from '@/lib/format';
import { barAfterScroll, isPart, placeLabel, positionOf, sectionFromHash, type BarState, type Part } from '@/lib/place';
import { recordProgress } from '@/lib/reading-state';
import { usePublishedHeight } from './ReadingMeasure';

/** The part of an edition on screen, as its own markup describes it. */
interface Page {
  date: string;
  part: Part;
  /** How many stories the briefing has, or sections the deep dive. */
  total: number;
}

/** How far down the screen, in percent, the line is that a story's top crosses to become the one being read. */
const READING_LINE = 30;
/** Further than any page is long, in CSS pixels: stretches an observer's view to everything above or below the screen. */
const FAR = 1_000_000;

/**
 * Watches the edition page on screen: which story or section the reader is on, whether they have reached
 * the end, and whether they are scrolling back up. The place is also kept for next time (see lib/reading-state).
 *
 * The page is found through the markup every edition page shares, because this bar sits in the layout and
 * outlives the pages: it looks again each time the address changes.
 */
function useReadingPlace(pathname: string) {
  const [page, setPage] = useState<Page | null>(null);
  const [position, setPosition] = useState(0);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setPosition(0);
    setShown(false);
    const main = document.querySelector<HTMLElement>('main[data-edition][data-part]');
    const date = main?.dataset.edition;
    const part = main?.dataset.part;
    if (!main || !date || !isPart(part)) {
      setPage(null);
      return;
    }
    const reading = main.querySelector<HTMLElement>(`[data-reading="${part}"]`);
    const marks = reading ? [...reading.querySelectorAll<HTMLElement>(part === 'briefing' ? '[data-story]' : 'h2')] : [];
    setPage({ date, part, total: marks.length });
    // Opening an edition is the first thing worth remembering about it.
    recordProgress(date, {});

    // A link from the briefing names a section by its number, because it cannot know the id made from the heading's
    // words. The address is then put right, so that going back or reloading does not jump here a second time.
    const section = part === 'deep-dive' ? sectionFromHash(window.location.hash) : null;
    const heading = section === null ? undefined : marks[section - 1];
    if (heading && !document.getElementById(window.location.hash.slice(1))) {
      heading.scrollIntoView();
      window.history.replaceState(null, '', heading.id ? `#${heading.id}` : window.location.pathname + window.location.search);
    }

    // A story counts as passed while any of it is above the reading line, so each one reports exactly when its
    // top crosses the line, in either direction and however far a jump carried the page.
    const passed = marks.map(() => false);
    const line = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) passed[marks.indexOf(entry.target as HTMLElement)] = entry.isIntersecting;
        const at = positionOf(passed);
        setPosition(at);
        // Going back up to the contents is not going back to before the first story: the place stays.
        if (at >= 1) recordProgress(date, part === 'briefing' ? { story: at } : { section: at });
      },
      { rootMargin: `${FAR}px 0px -${100 - READING_LINE}% 0px` },
    );
    for (const mark of marks) line.observe(mark);

    // The reading content stops reaching below the screen at the moment its last line comes onto it.
    const end = new IntersectionObserver(
      ([entry]) => {
        if (entry && !entry.isIntersecting) recordProgress(date, part === 'briefing' ? { briefing: true } : { deepDive: true });
      },
      { rootMargin: `-100% 0px ${FAR}px 0px` },
    );
    if (reading) end.observe(reading);

    // Where the site header ends. Measured when the page changes height, never while scrolling.
    let headerEnd = 0;
    const measure = new ResizeObserver(() => {
      headerEnd = main.getBoundingClientRect().top + window.scrollY;
    });
    measure.observe(document.body);

    let bar: BarState = { shown: false, anchor: window.scrollY };
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const next = barAfterScroll(bar, window.scrollY, headerEnd);
        if (next.shown !== bar.shown) setShown(next.shown);
        bar = next;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      line.disconnect();
      end.disconnect();
      measure.disconnect();
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return { page, position, shown };
}

/**
 * Keeps the reader's place in a long page: a line across the top of the screen for how far through the reading
 * they are, and a bar that comes back when they scroll up, saying which story they are on and offering the way out.
 */
export function ReadingBar() {
  const { page, position, shown } = useReadingPlace(usePathname());
  // Jump targets stop below the bar however many rows it takes up (see reading-bar.css).
  const bar = usePublishedHeight<HTMLElement>('--reading-bar-height', page !== null);

  return (
    <>
      {/* Drawn by the stylesheet alone, from the scroll position, so it works before any script has loaded. */}
      <div className="reading-progress" aria-hidden="true" />
      {page && (
        <nav ref={bar} className={`reading-bar${shown ? ' reading-bar--shown' : ''}`} aria-label="Your place">
          <div className="reading-bar__inner">
            {/* Plain text, not a live region: a screen reader is not interrupted each time the story changes. */}
            <p className="reading-bar__place">{placeLabel(page.part, position, page.total)}</p>
            <div className="reading-bar__links">
              {page.part === 'briefing' ? (
                <a className="reading-bar__link" href="#contents">
                  Contents
                </a>
              ) : (
                <Link className="reading-bar__link" href={editionPath(page.date)}>
                  Briefing
                </Link>
              )}
              <Link className="reading-bar__link" href="/glossary">
                Glossary
              </Link>
            </div>
          </div>
        </nav>
      )}
    </>
  );
}
