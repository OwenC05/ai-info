import { deepDivePath } from './format';
import { isFinished, type EditionProgress } from './reading-state';

/** The two pages of an edition that are read from top to bottom. */
export type Part = 'briefing' | 'deep-dive';

export const isPart = (value: string | undefined): value is Part => value === 'briefing' || value === 'deep-dive';

/**
 * Which story or section the reader is on: the last one whose top has gone above the reading line.
 * `passed` has one entry per story or section in page order. 0 means the reader is still above the first.
 */
export const positionOf = (passed: readonly boolean[]): number => passed.lastIndexOf(true) + 1;

/** What the reading bar says about where the reader is: "Story 4 of 7", or the name of the page before the first story. */
export function placeLabel(part: Part, position: number, total: number): string {
  if (position < 1 || total < 1) return part === 'briefing' ? 'Briefing' : 'Deep dive';
  return `${part === 'briefing' ? 'Story' : 'Section'} ${Math.min(position, total)} of ${total}`;
}

/** Whether the reading bar is on screen, and the scroll position its next move is measured from. */
export interface BarState {
  shown: boolean;
  anchor: number;
}

/** A scroll shorter than this, in CSS pixels, is a wobbling thumb and not a change of direction. */
export const SCROLL_TOLERANCE = 8;

/**
 * The bar after the page has scrolled to `y`: shown once the reader scrolls up, hidden once they scroll down,
 * and always hidden above `headerEnd`, where the site header is on screen and the bar would only repeat it.
 * Returns the same object when nothing changed.
 */
export function barAfterScroll(bar: BarState, y: number, headerEnd: number): BarState {
  if (y <= headerEnd) return bar.shown || bar.anchor !== y ? { shown: false, anchor: y } : bar;
  const moved = y - bar.anchor;
  if (Math.abs(moved) < SCROLL_TOLERANCE) return bar;
  return { shown: moved < 0, anchor: y };
}

/** The anchor a link from another page uses for the deep dive's nth section, whose own id is made from its heading. */
export const sectionAnchor = (section: number): string => `section-${section}`;

/** The section a `#section-3` address asks for, or null for any other address. */
export function sectionFromHash(hash: string): number | null {
  const match = /^#section-(\d+)$/.exec(hash);
  return match ? Number(match[1]) : null;
}

export interface Resume {
  href: string;
  label: string;
}

/**
 * Where "continue reading" leads for an edition, or null when there is nowhere to continue from:
 * the edition has not been opened, the reader is still on the first story, or it has all been read.
 */
export function resumeTarget(progress: EditionProgress | null, date: string, stories: number): Resume | null {
  if (!progress || isFinished(progress)) return null;
  // An edition written again with fewer stories still has a last story to go back to.
  const story = Math.min(progress.story, stories);
  if (!progress.briefing && story >= 2) return { href: `#story-${story}`, label: `Continue at story ${story}` };
  if (progress.deepDive) return null;
  // Past the briefing, or straight to the deep dive without finishing it: the place to go back to is in the deep dive.
  const started = progress.section >= 2;
  if (!progress.briefing && !started) return null;
  return { href: `${deepDivePath(date)}${started ? `#${sectionAnchor(progress.section)}` : ''}`, label: 'Continue with the deep dive' };
}
