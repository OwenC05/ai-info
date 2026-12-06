import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Edition } from '../pipeline/edition';

/**
 * Editions are JSON files written by `pnpm edition --publish` and committed with the code.
 * EDITIONS_DIR points the app at another folder, such as the sample editions used while developing.
 *
 * Every page is built ahead of time, so these files are read while building and never by a running server.
 * The `turbopackIgnore` comments say so to the bundler, which would otherwise pack the whole project into
 * the server output in case the folder were read at run time.
 */
const EDITIONS_DIR = path.resolve(/* turbopackIgnore: true */ process.env.EDITIONS_DIR ?? 'editions');
const EDITION_FILE = /^(\d{4}-\d{2}-\d{2})\.json$/;

function checkEdition(value: unknown, file: string): Edition {
  const edition = value as Partial<Edition> | null;
  const usable =
    edition !== null &&
    typeof edition === 'object' &&
    typeof edition.date === 'string' &&
    typeof edition.intro === 'string' &&
    Array.isArray(edition.stories) &&
    edition.stories.length > 0 &&
    typeof edition.deepDive?.body === 'string' &&
    Array.isArray(edition.alsoNotable) &&
    typeof edition.minutes?.briefing === 'number';
  if (!usable) throw new Error(`${file} is not a complete edition. Write it again with "pnpm edition --publish".`);
  return edition as Edition;
}

/** Dates that have an edition, newest first. */
export async function editionDates(): Promise<string[]> {
  let files: string[];
  try {
    files = await readdir(/* turbopackIgnore: true */ EDITIONS_DIR);
  } catch {
    return [];
  }
  return files
    .map((file) => EDITION_FILE.exec(file)?.[1])
    .filter((date): date is string => date !== undefined)
    .sort()
    .reverse();
}

export async function getEdition(date: string): Promise<Edition | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const file = path.join(EDITIONS_DIR, `${date}.json`);
  let text: string;
  try {
    text = await readFile(/* turbopackIgnore: true */ file, 'utf8');
  } catch {
    return null;
  }
  return checkEdition(JSON.parse(text), file);
}

export async function latestEdition(): Promise<Edition | null> {
  const [latest] = await editionDates();
  return latest ? getEdition(latest) : null;
}

/** The edition published before this one, if there is one. */
export async function previousEdition(date: string): Promise<Edition | null> {
  const earlier = (await editionDates()).find((other) => other < date);
  return earlier ? getEdition(earlier) : null;
}

let everyEdition: Promise<Edition[]> | undefined;

/** Every edition, newest first. Read once per build; read afresh on each request while developing. */
export function allEditions(): Promise<Edition[]> {
  const load = async () => {
    const editions = await Promise.all((await editionDates()).map(getEdition));
    return editions.filter((edition) => edition !== null);
  };
  if (process.env.NODE_ENV !== 'production') return load();
  everyEdition ??= load();
  return everyEdition;
}
