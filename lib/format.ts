const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** Small counts read better as words: "seven stories". */
export const countWord = (count: number): string => NUMBER_WORDS[count] ?? String(count);

export const plural = (count: number, one: string, many = `${one}s`): string => (count === 1 ? one : many);

/** An edition's date ("2026-12-05") is a calendar day, so it is formatted without a time zone shifting it. */
const asDay = (date: string) => new Date(`${date}T12:00:00Z`);
const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(asDay(date));

export const weekday = (date: string): string => part(date, { weekday: 'long' });
export const dayAndMonth = (date: string): string => part(date, { day: 'numeric', month: 'long' });
export const year = (date: string): string => part(date, { year: 'numeric' });
export const monthAndYear = (date: string): string => part(date, { month: 'long', year: 'numeric' });
export const fullDate = (date: string): string => `${weekday(date)} ${dayAndMonth(date)}`;

/** When the edition was written, in the reader's own time (London). */
export const londonTime = (iso: string): string =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }).format(new Date(iso));

/** Links in an edition come from pages on the web, so only ordinary web addresses become links. */
export function webLink(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export const editionPath = (date: string): string => `/e/${date}`;
export const deepDivePath = (date: string): string => `/e/${date}/deep-dive`;

const MODEL_NAMES: Record<string, string> = {
  'claude-haiku-5-5': 'Claude Haiku 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-opus-5-5': 'Claude Opus 5.5',
};
export const modelName = (id: string): string => MODEL_NAMES[id] ?? id;
