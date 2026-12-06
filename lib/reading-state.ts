import { useSyncExternalStore } from 'react';

/** How far the reader got through one edition. Kept on the device, in the browser's local storage. */
export interface EditionProgress {
  /** The story they were last on in the briefing, counted from 1. 0 before the first story. */
  story: number;
  /** The section of the deep dive they were last on, counted from 1. 0 before the first section. */
  section: number;
  /** They reached the end of the last story. */
  briefing: boolean;
  /** They reached the end of the deep dive. */
  deepDive: boolean;
  /** When this last changed, as an ISO time. */
  at: string;
}

/** Progress for every edition the reader has opened, keyed by edition date (YYYY-MM-DD). */
export type ReadingState = Readonly<Record<string, EditionProgress>>;

export type ProgressChange = Partial<Pick<EditionProgress, 'story' | 'section' | 'briefing' | 'deepDive'>>;

const STORAGE_KEY = 'ai-briefing.reading.v1';
/** About six months of daily editions. Older progress is dropped. */
const MAX_EDITIONS = 180;
const EMPTY: ReadingState = Object.freeze({});
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const count = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0);

/** Reads stored progress, ignoring anything that is not in the expected shape. */
export function parseReadingState(raw: string | null): ReadingState {
  if (!raw) return EMPTY;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return EMPTY;
  const state: Record<string, EditionProgress> = {};
  for (const [date, entry] of Object.entries(value)) {
    if (!DATE.test(date) || entry === null || typeof entry !== 'object') continue;
    const { story, section, briefing, deepDive, at } = entry as Record<string, unknown>;
    state[date] = {
      story: count(story),
      section: count(section),
      briefing: briefing === true,
      deepDive: deepDive === true,
      at: typeof at === 'string' ? at : '',
    };
  }
  return state;
}

/**
 * The state after a change to one edition. "Finished" is never undone: once the briefing or the deep dive
 * has been read to the end it stays read, whatever is passed later. Returns the same object when nothing changed.
 */
export function withProgress(state: ReadingState, date: string, change: ProgressChange, now: string): ReadingState {
  if (!DATE.test(date)) return state;
  const before = state[date] ?? { story: 0, section: 0, briefing: false, deepDive: false, at: '' };
  const after: EditionProgress = {
    story: change.story === undefined ? before.story : count(change.story),
    section: change.section === undefined ? before.section : count(change.section),
    briefing: before.briefing || change.briefing === true,
    deepDive: before.deepDive || change.deepDive === true,
    at: now,
  };
  const same =
    state[date] !== undefined &&
    after.story === before.story &&
    after.section === before.section &&
    after.briefing === before.briefing &&
    after.deepDive === before.deepDive;
  if (same) return state;
  const dates = [...new Set([...Object.keys(state), date])].sort().slice(-MAX_EDITIONS);
  return Object.fromEntries(dates.map((each) => [each, each === date ? after : state[each]!]));
}

/** Whether the whole edition, briefing and deep dive, has been read. */
export const isFinished = (progress: EditionProgress | null | undefined): boolean => Boolean(progress?.briefing && progress.deepDive);

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedState: ReadingState = EMPTY;

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage is blocked (private browsing, a full disk): the app still reads, it just does not remember.
    return null;
  }
}

/** Everything stored on this device. Only call it in the browser. */
export function readingState(): ReadingState {
  const raw = readStorage();
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedState = parseReadingState(raw);
  }
  return cachedState;
}

/** Records a change to how far the reader is through an edition, and tells every component that is watching. */
export function recordProgress(date: string, change: ProgressChange): void {
  const before = readingState();
  const after = withProgress(before, date, change, new Date().toISOString());
  if (after === before) return;
  const raw = JSON.stringify(after);
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    return;
  }
  cachedRaw = raw;
  cachedState = after;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab or window of the app changed it.
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

const nothingYet = (): ReadingState => EMPTY;

/**
 * Progress for every edition, for client components. It is empty while the page is rendered on the server and
 * on the first render in the browser, then fills in, so markup that depends on it must also make sense when empty.
 */
export function useReadingState(): ReadingState {
  return useSyncExternalStore(subscribe, readingState, nothingYet);
}

/** Progress through one edition, or null if the reader has not opened it on this device. */
export function useProgress(date: string): EditionProgress | null {
  return useReadingState()[date] ?? null;
}
