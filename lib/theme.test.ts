import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PAGE_COLOUR,
  THEME_CHOICES,
  THEME_SCRIPT,
  THEME_STORAGE_KEY,
  applyTheme,
  parseThemeChoice,
  schemeOfColour,
  themeAttribute,
  toolbarMedia,
  type ThemeDocument,
} from './theme';

/** An element that remembers its attributes and counts how often they were written. */
class FakeElement {
  writes = 0;
  private readonly attributes = new Map<string, string>();

  constructor(attributes: Record<string, string> = {}) {
    for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.writes += 1;
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.writes += 1;
    this.attributes.delete(name);
  }
}

/** A page as it arrives from the server: no `data-theme`, and one toolbar colour for each scheme. */
function arrivingPage() {
  const root = new FakeElement({ lang: 'en-GB' });
  const light = new FakeElement({ name: 'theme-color', content: PAGE_COLOUR.light, media: '(prefers-color-scheme: light)' });
  const dark = new FakeElement({ name: 'theme-color', content: PAGE_COLOUR.dark, media: '(prefers-color-scheme: dark)' });
  const other = new FakeElement({ name: 'theme-color', content: '#ff0000', media: 'print' });
  const page: ThemeDocument = {
    documentElement: root,
    querySelectorAll: (selector) => (selector === 'meta[name="theme-color"]' ? [light, dark, other] : []),
  };
  const look = () => ({
    theme: root.getAttribute('data-theme'),
    light: light.getAttribute('media'),
    dark: dark.getAttribute('media'),
    other: other.getAttribute('media'),
  });
  const writes = () => root.writes + light.writes + dark.writes + other.writes;
  return { page, look, writes };
}

const AUTOMATIC = { theme: null, light: '(prefers-color-scheme: light)', dark: '(prefers-color-scheme: dark)', other: 'print' };

/** Runs the script for the page's head against a stored value and a page, the way a browser would. */
function runScript(stored: string | null | Error, page: ThemeDocument): void {
  const storage = {
    getItem(key: string): string | null {
      if (stored instanceof Error) throw stored;
      return key === THEME_STORAGE_KEY ? stored : null;
    },
  };
  new Function('localStorage', 'document', THEME_SCRIPT)(storage, page);
}

describe('parseThemeChoice', () => {
  it('keeps a stored light or dark choice', () => {
    expect(parseThemeChoice('light')).toBe('light');
    expect(parseThemeChoice('dark')).toBe('dark');
  });

  it('follows the device when nothing usable is stored', () => {
    for (const raw of [null, undefined, '', 'auto', 'Dark', 'sepia', '{"theme":"dark"}']) expect(parseThemeChoice(raw)).toBe('auto');
  });
});

describe('themeAttribute and toolbarMedia', () => {
  it('leaves the attribute off for automatic, so the media query decides', () => {
    expect(themeAttribute('auto')).toBeNull();
    expect(themeAttribute('light')).toBe('light');
    expect(themeAttribute('dark')).toBe('dark');
  });

  it('lets the device pick the toolbar colour for automatic', () => {
    expect(toolbarMedia('auto', 'light')).toBe('(prefers-color-scheme: light)');
    expect(toolbarMedia('auto', 'dark')).toBe('(prefers-color-scheme: dark)');
  });

  it('switches the chosen colour on for every device and the other one off', () => {
    expect(toolbarMedia('light', 'light')).toBe('all');
    expect(toolbarMedia('light', 'dark')).toBe('not all');
    expect(toolbarMedia('dark', 'dark')).toBe('all');
    expect(toolbarMedia('dark', 'light')).toBe('not all');
  });

  it('knows which scheme a toolbar colour belongs to', () => {
    expect(schemeOfColour(PAGE_COLOUR.light)).toBe('light');
    expect(schemeOfColour(PAGE_COLOUR.dark)).toBe('dark');
    expect(schemeOfColour('#ff0000')).toBeNull();
    expect(schemeOfColour(null)).toBeNull();
  });
});

describe('applyTheme', () => {
  it('changes nothing on a page that is already automatic', () => {
    const { page, look, writes } = arrivingPage();
    applyTheme('auto', page);
    expect(look()).toEqual(AUTOMATIC);
    expect(writes()).toBe(0);
  });

  it('fixes the page and the toolbar to light', () => {
    const { page, look } = arrivingPage();
    applyTheme('light', page);
    expect(look()).toEqual({ theme: 'light', light: 'all', dark: 'not all', other: 'print' });
  });

  it('fixes the page and the toolbar to dark', () => {
    const { page, look } = arrivingPage();
    applyTheme('dark', page);
    expect(look()).toEqual({ theme: 'dark', light: 'not all', dark: 'all', other: 'print' });
  });

  it('goes from one choice to another and back to automatic', () => {
    const { page, look } = arrivingPage();
    applyTheme('dark', page);
    applyTheme('light', page);
    expect(look()).toEqual({ theme: 'light', light: 'all', dark: 'not all', other: 'print' });
    applyTheme('auto', page);
    expect(look()).toEqual(AUTOMATIC);
  });

  it('writes nothing when it is called again with the same choice', () => {
    const { page, writes } = arrivingPage();
    applyTheme('dark', page);
    const after = writes();
    applyTheme('dark', page);
    expect(writes()).toBe(after);
  });
});

describe('THEME_SCRIPT', () => {
  it('leaves the page exactly as applyTheme would, whatever is stored', () => {
    for (const stored of [null, '', 'light', 'dark', 'auto', 'sepia']) {
      const byScript = arrivingPage();
      runScript(stored, byScript.page);
      const byFunction = arrivingPage();
      applyTheme(parseThemeChoice(stored), byFunction.page);
      expect(byScript.look(), `stored ${JSON.stringify(stored)}`).toEqual(byFunction.look());
    }
  });

  it('applies every fixed choice the setting offers', () => {
    for (const choice of THEME_CHOICES.filter((each) => each !== 'auto')) {
      const { page, look } = arrivingPage();
      runScript(choice, page);
      expect(look().theme).toBe(choice);
    }
  });

  it('leaves the page alone, without an error, when storage is blocked', () => {
    const { page, look, writes } = arrivingPage();
    expect(() => runScript(new Error('storage is blocked'), page)).not.toThrow();
    expect(look()).toEqual(AUTOMATIC);
    expect(writes()).toBe(0);
  });

  it('is old-fashioned script that cannot end the script element it sits in', () => {
    expect(THEME_SCRIPT).not.toMatch(/<\/script|<!--/i);
    expect(THEME_SCRIPT).not.toMatch(/=>|\b(?:let|const)\b/);
  });
});

describe('PAGE_COLOUR', () => {
  it('is the page colour the stylesheet gives each theme', () => {
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    const paper = /--paper:\s*light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)/i.exec(css);
    expect(paper, 'app/globals.css sets --paper with light-dark()').not.toBeNull();
    expect({ light: paper?.[1], dark: paper?.[2] }).toEqual(PAGE_COLOUR);
  });
});
