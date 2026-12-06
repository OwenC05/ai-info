'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

/*
  The parts of a term's explanation that answer the reader: the mark in the text they tap, and the note it opens.
  The explanation itself is rendered on the server and passed in as children, so it is in the page before any
  script runs and when the app is offline.
*/

interface OpenNotes {
  isOpen(note: string): boolean;
  setOpen(note: string, open: boolean): void;
}

const NONE: ReadonlySet<string> = new Set();

// Outside a TermScope nothing opens, and nothing breaks.
const OpenNotesContext = createContext<OpenNotes>({ isOpen: () => false, setOpen: () => {} });

/** Remembers which notes of one story or one article are open, for the marks and the notes inside it. */
export function TermScope({ children }: { children: ReactNode }) {
  const [open, setOpenNotes] = useState(NONE);

  const setOpen = useCallback((note: string, next: boolean) => {
    setOpenNotes((current) => {
      if (current.has(note) === next) return current;
      const changed = new Set(current);
      if (next) changed.add(note);
      else changed.delete(note);
      return changed;
    });
  }, []);

  const notes = useMemo<OpenNotes>(() => ({ isOpen: (note) => open.has(note), setOpen }), [open, setOpen]);
  return <OpenNotesContext value={notes}>{children}</OpenNotesContext>;
}

interface TermMarkProps {
  id: string;
  /** The id of the note this opens. */
  note: string;
  /** New to the reader, so it gets the highlighter. A term they have met before gets a quieter mark. */
  fresh: boolean;
  /** Other pages link to this mark by its id: arriving by such a link opens the note. */
  linked: boolean;
  children: ReactNode;
}

/**
 * A term in running text. Tapping it opens its explanation after the paragraph, and tapping again closes it.
 *
 * It is not a `<button>`, because a button is laid out as one piece: a long term would move whole to the next
 * line and leave the line before it short. It is text with the role of a button, so it breaks across lines where
 * the words around it would, and the keys a button answers to are handled here.
 */
export function TermMark({ id, note, fresh, linked, children }: TermMarkProps) {
  const { isOpen, setOpen } = useContext(OpenNotesContext);
  const open = isOpen(note);
  // Space acts when it is let go, as it does on a button, and the mark shows as pressed while it is held.
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!linked) return;
    // The browser does the scrolling. This only opens the note, on arrival and when a link on the page points here.
    const openIfLinkedTo = () => {
      if (window.location.hash === `#${id}`) setOpen(note, true);
    };
    openIfLinkedTo();
    window.addEventListener('hashchange', openIfLinkedTo);
    return () => window.removeEventListener('hashchange', openIfLinkedTo);
  }, [id, linked, note, setOpen]);

  const toggle = () => setOpen(note, !open);

  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === ' ') {
      // Or the page would scroll.
      event.preventDefault();
      setHeld(true);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      // A key held down repeats, and the note should not flicker open and shut.
      if (!event.repeat) toggle();
    } else if (event.key === 'Escape' && open) {
      setOpen(note, false);
    }
  };

  const onKeyUp = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== ' ' || !held) return;
    setHeld(false);
    toggle();
  };

  return (
    <span
      className={`term ${fresh ? 'term--new' : 'term--met'}`}
      id={id}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      aria-controls={note}
      data-pressed={held ? '' : undefined}
      onClick={toggle}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => setHeld(false)}
    >
      {/* The outer piece is the area a finger hits; this one is what is seen. See `.term` in story.css. */}
      <span className="term__words">{children}</span>
    </span>
  );
}

interface TermNoteProps {
  /**
   * `inline` opens after the paragraph that uses the term, and is the note a phone shows.
   * `margin` is the copy a wide screen always shows beside the text.
   */
  placement: 'inline' | 'margin';
  /** The id the mark opens. The inline note carries it. */
  note: string;
  /** The id of the mark, which takes the focus back when the note is closed. */
  mark: string;
  /** What the close button is called for someone who cannot see which note it belongs to. */
  closeLabel: string;
  children: ReactNode;
}

export function TermNote({ placement, note, mark, closeLabel, children }: TermNoteProps) {
  const { isOpen, setOpen } = useContext(OpenNotesContext);
  const open = isOpen(note);
  const margin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = margin.current;
    // In the margin the note is always on show, so opening it only has to draw the eye. If it has scrolled out of
    // sight, bring it back by the shortest distance. `offsetParent` is null on a phone, where this copy is not shown.
    if (!open || !element || element.offsetParent === null) return;
    const box = element.getBoundingClientRect();
    if (box.top >= 0 && box.bottom <= window.innerHeight) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
  }, [open]);

  if (placement === 'margin') {
    return (
      <div className="term-note term-note--margin" data-open={open ? '' : undefined} ref={margin}>
        {children}
      </div>
    );
  }

  const close = () => {
    setOpen(note, false);
    // The close button is about to disappear, and the focus would be lost with it.
    document.getElementById(mark)?.focus();
  };

  return (
    <div
      className="term-note term-note--inline"
      id={note}
      role="note"
      hidden={!open}
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      {children}
      <button type="button" className="term-note__close" aria-label={closeLabel} onClick={close}>
        Close
      </button>
    </div>
  );
}
