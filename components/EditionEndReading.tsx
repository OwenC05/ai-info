'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { editionPath } from '@/lib/format';
import { useProgress } from '@/lib/reading-state';
import { endState } from '@/lib/reading-words';

interface EditionEndReadingProps {
  date: string;
  /** How many stories the briefing has. */
  stories: number;
  /** The addresses this edition's briefing is read at. */
  briefingPaths: string[];
}

/** The part of the browser's Navigation API used here. Not every browser has it. */
interface HistoryEntries {
  currentEntry: { index: number } | null;
  entries(): { url: string | null }[];
}

/**
 * The page the reader was on before this one: its path, null when this is the first page of the visit, and
 * undefined when the browser cannot say.
 */
function previousPath(): string | null | undefined {
  const navigation = (window as { navigation?: HistoryEntries }).navigation;
  const current = navigation?.currentEntry;
  if (!navigation || !current) return undefined;
  const url = navigation.entries()[current.index - 1]?.url;
  return url ? new URL(url).pathname : null;
}

/**
 * Where the reader's own reading of the edition stands, and the ways on from its end.
 *
 * Nothing is known about their reading on the server or on the first render in the browser. The sentence about
 * it has a line of its own that is there from the start, so nothing moves when it fills in.
 */
export function EditionEndReading({ date, stories, briefingPaths }: EditionEndReadingProps) {
  const router = useRouter();
  const { status, resume, briefingLink } = endState(useProgress(date), stories);
  const briefing = resume === null ? editionPath(date) : `${editionPath(date)}#story-${resume}`;

  /**
   * Going back to the briefing must not add a page to the history, or Android's back button would then walk the
   * reader through the deep dive and the briefing a second time. A reader who came here from the briefing goes
   * back the way they came. If the browser cannot say where they came from, the briefing takes this page's place.
   */
  function backWithoutALoop(event: { preventDefault(): void }) {
    // A link to one story has to load that address, so it replaces this page (see `replace` below).
    if (resume !== null) return;
    const from = previousPath();
    if (from === undefined) {
      event.preventDefault();
      router.replace(briefing);
    } else if (from !== null && briefingPaths.includes(from)) {
      event.preventDefault();
      window.history.back();
    }
  }

  return (
    <>
      {/* A later line about days read in a row belongs in this paragraph, after the sentence. */}
      <p className="end__status">{status}</p>
      <nav className="end__ways" aria-label="Where next">
        {/* The slot keeps its width whatever the link says, so "Archive" does not move when the words change. */}
        <span className="end__slot">
          <Link className="end__way" href={briefing} replace={resume !== null} onNavigate={backWithoutALoop}>
            {briefingLink}
          </Link>
        </span>
        <Link className="end__way" href="/archive">
          Archive
        </Link>
      </nav>
    </>
  );
}
