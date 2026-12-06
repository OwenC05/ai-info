/*
  The sections of a deep dive. Each heading gets an id made from its words, so that a link to a section still
  works after the page is rebuilt, and the reading bar can count the sections and link to them.
*/

/** "How far to trust this" becomes "how-far-to-trust-this". Accents are dropped, so the id is plain ASCII. */
const slug = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/**
 * An id for each heading, in order. The "section-" prefix keeps a heading called "Content" or "Contents" from
 * taking an id the page already uses. Two headings with the same words get "-2", "-3" and so on.
 */
export function sectionIds(headings: readonly string[]): string[] {
  const used = new Set<string>();
  return headings.map((heading, index) => {
    const base = `section-${slug(heading) || index + 1}`;
    let id = base;
    for (let copy = 2; used.has(id); copy += 1) id = `${base}-${copy}`;
    used.add(id);
    return id;
  });
}

/** The quiet label above a section heading, in the same words as the "1 of 7" above a story. */
export const sectionLabel = (position: number, total: number): string => `Section ${position} of ${total}`;
