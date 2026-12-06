/** How the reader wants the app to look: follow the device, or always light, or always dark. */
export type ThemeChoice = 'auto' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

export const THEME_CHOICES: readonly ThemeChoice[] = ['auto', 'light', 'dark'];

/** Where the choice is kept in the browser's local storage. Nothing is stored for 'auto'. */
export const THEME_STORAGE_KEY = 'ai-briefing.theme.v1';

/**
 * The page colour of each theme, which the browser's toolbar and the phone's status bar take on.
 * These must stay the same as `--paper` in app/globals.css; lib/theme.test.ts checks that they do.
 */
export const PAGE_COLOUR: Readonly<Record<Scheme, string>> = { light: '#f6f7f2', dark: '#20382e' };

/** Reads a stored choice. Anything that is not a known theme means "follow the device". */
export const parseThemeChoice = (raw: string | null | undefined): ThemeChoice => (raw === 'light' || raw === 'dark' ? raw : 'auto');

/** The `data-theme` attribute on `<html>` for a choice. There is none for 'auto', so the media query decides. */
export const themeAttribute = (choice: ThemeChoice): Scheme | null => (choice === 'auto' ? null : choice);

/**
 * The `media` attribute for the toolbar colour of one scheme. The page carries one `<meta name="theme-color">`
 * for each scheme; a fixed choice switches its own one on for every device and the other one off.
 */
export function toolbarMedia(choice: ThemeChoice, scheme: Scheme): string {
  if (choice === 'auto') return `(prefers-color-scheme: ${scheme})`;
  return choice === scheme ? 'all' : 'not all';
}

/** Which scheme a toolbar colour belongs to, or null if it is not one of ours. */
export function schemeOfColour(colour: string | null): Scheme | null {
  if (colour === PAGE_COLOUR.light) return 'light';
  if (colour === PAGE_COLOUR.dark) return 'dark';
  return null;
}

const TOOLBAR_COLOURS = 'meta[name="theme-color"]';

/** As much of an element as applying a theme needs, so that it can be tested without a browser. */
interface ThemeElement {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/** As much of `document` as applying a theme needs. */
export interface ThemeDocument {
  documentElement: ThemeElement;
  querySelectorAll(selector: string): ArrayLike<ThemeElement>;
}

/**
 * Makes the page show a choice: the tokens and `color-scheme` follow `data-theme` on `<html>`, and the toolbar
 * follows the `media` of each toolbar colour. Safe to call again at any time; it only writes what is wrong.
 */
export function applyTheme(choice: ThemeChoice, page: ThemeDocument): void {
  const root = page.documentElement;
  const attribute = themeAttribute(choice);
  if (root.getAttribute('data-theme') !== attribute) {
    if (attribute === null) root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', attribute);
  }
  for (const meta of Array.from(page.querySelectorAll(TOOLBAR_COLOURS))) {
    const scheme = schemeOfColour(meta.getAttribute('content'));
    if (scheme === null) continue;
    const media = toolbarMedia(choice, scheme);
    if (meta.getAttribute('media') !== media) meta.setAttribute('media', media);
  }
}

/**
 * The same as `applyTheme(parseThemeChoice(stored), document)`, written out as a script for the page's `<head>`.
 * It runs while the page is being read in, before anything is painted, so a reader who chose a theme never sees
 * the other one first. It does nothing for 'auto', which is how the page arrives. Kept small and free of
 * anything newer than ES5 because it is not compiled; lib/theme.test.ts runs it against `applyTheme`.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(t!=="light"&&t!=="dark")return;var d=document;d.documentElement.setAttribute("data-theme",t);var m=d.querySelectorAll(${JSON.stringify(TOOLBAR_COLOURS)});for(var i=0;i<m.length;i++){var c=m[i].getAttribute("content");var s=c===${JSON.stringify(PAGE_COLOUR.light)}?"light":c===${JSON.stringify(PAGE_COLOUR.dark)}?"dark":"";if(s)m[i].setAttribute("media",s===t?"all":"not all")}}catch(e){}})()`;
