import { dayAndMonth, londonTime, weekday } from './format';

/** Each day's edition is published by this hour, London time. */
export const PUBLISHED_BY_HOUR = 7;

const LONDON_CLOCK = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  // Midnight is hour 0, never 24.
  hourCycle: 'h23',
});

/** The calendar day ("2026-12-05") and the hour in London at a moment in time, whatever the device's own time zone. */
export function londonClock(at: Date): { day: string; hour: number } {
  const parts = new Map(LONDON_CLOCK.formatToParts(at).map((part) => [part.type, part.value]));
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? '';
  return { day: `${value('year')}-${value('month')}-${value('day')}`, hour: Number(value('hour')) };
}

export const londonDay = (at: Date): string => londonClock(at).day;

/** Whether today's edition should be out by now. */
export const isPastPublishing = (at: Date): boolean => londonClock(at).hour >= PUBLISHED_BY_HOUR;

/** Whole days from one calendar day to a later one. Negative when `to` is the earlier of the two. */
export function daysBetween(from: string, to: string): number {
  const day = (date: string) => Date.parse(`${date}T00:00:00Z`);
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** How the service worker marks a page it answered from the copy saved on this device, and why it had to. */
export interface SavedCopy {
  /** When the copy was saved, as an ISO time, or null for a copy saved before saving times were kept. */
  at: string | null;
  /** "offline" when the network could not be reached, "slow" when it took too long to answer. */
  why: 'offline' | 'slow';
}

/**
 * Reads the service worker's mark from the page's own Server-Timing entries
 * (`performance.getEntriesByType('navigation')[0].serverTiming`). A page that came from the network has no mark.
 */
export function savedCopyFrom(timing: ReadonlyArray<{ name: string; description: string }> | undefined): SavedCopy | null {
  const saved = timing?.find((entry) => entry.name === 'saved-copy');
  if (!saved) return null;
  const at = Number.isNaN(Date.parse(saved.description)) ? null : saved.description;
  const why = timing?.find((entry) => entry.name === 'saved-because')?.description === 'slow' ? 'slow' : 'offline';
  return { at, why };
}

const EDITION_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The newest edition's date as `/latest.json` gives it: `{ "date": "2026-12-05" }`, or `{ "date": null }` before
 * the first edition. Undefined for anything else, which is treated like no answer at all.
 */
export function newestFrom(answer: unknown): string | null | undefined {
  if (answer === null || typeof answer !== 'object' || !('date' in answer)) return undefined;
  const { date } = answer;
  if (date === null) return null;
  return typeof date === 'string' && EDITION_DATE.test(date) ? date : undefined;
}

const isNewer = (newest: string | null | undefined, built: string | null): newest is string =>
  typeof newest === 'string' && (built === null || newest > built);

/**
 * What is known about the newest edition after asking the server again. `answer` is undefined when it could not
 * be reached. A newer edition, once seen, stays seen; anything else is only as good as the latest answer.
 */
export function newestAfterCheck(known: string | null | undefined, answer: string | null | undefined, built: string | null): string | null | undefined {
  if (answer !== undefined) return answer;
  return isNewer(known, built) ? known : undefined;
}

export type Notice =
  /** The server has an edition newer than any this copy of the app was built with. */
  | { kind: 'new' }
  /** The page on screen is the copy saved on this device, and the server has not been reached since. */
  | { kind: 'saved'; copy: SavedCopy }
  /** Today's edition is late, so the home page is still showing an earlier day's. */
  | { kind: 'not-yet'; latest: string };

interface NoticeFacts {
  now: Date;
  /** The newest edition this copy of the app was built with. */
  built: string | null;
  /** The newest edition the server has, once it has answered. Undefined until then, and when it cannot be reached. */
  newest: string | null | undefined;
  /** Set when the page came from the copy saved on this device. */
  saved: SavedCopy | null;
  /** The home page, which promises today's edition. Other pages show an edition the reader chose. */
  home: boolean;
}

/** Which one thing, if any, the reader should be told about how current this page is. */
export function editionNotice({ now, built, newest, saved, home }: NoticeFacts): Notice | null {
  if (isNewer(newest, built)) return { kind: 'new' };
  // Once the server has answered and has nothing newer, a saved copy is as good as a fresh one.
  if (saved && newest === undefined) return { kind: 'saved', copy: saved };
  const late = home && built !== null && newest !== undefined && isPastPublishing(now) && built < londonDay(now);
  return late ? { kind: 'not-yet', latest: built } : null;
}

/** "at 07:12" for today, "yesterday at 07:12", and the date alone for anything older. */
function savedWhen(at: string, now: Date): string {
  const day = londonDay(new Date(at));
  const age = daysBetween(day, londonDay(now));
  if (age <= 0) return `at ${londonTime(at)}`;
  if (age === 1) return `yesterday at ${londonTime(at)}`;
  return `on ${dayAndMonth(day)}`;
}

/** The notice in words. The "new" notice is followed by a link that loads the new edition. */
export function noticeText(notice: Notice, now: Date): string {
  switch (notice.kind) {
    case 'new':
      return 'A new edition is out.';
    case 'saved': {
      const reason = notice.copy.why === 'slow' ? 'The connection is slow.' : "You're offline.";
      const copy = notice.copy.at ? `This copy was saved ${savedWhen(notice.copy.at, now)}.` : 'This is a saved copy.';
      return `${reason} ${copy}`;
    }
    case 'not-yet': {
      // A weekday names one day only within the past week.
      const age = daysBetween(notice.latest, londonDay(now));
      const which = age >= 1 && age <= 6 ? `This is ${weekday(notice.latest)}'s.` : `This one is from ${dayAndMonth(notice.latest)}.`;
      return `Today's edition isn't out yet. ${which}`;
    }
  }
}
