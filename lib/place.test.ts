import { describe, expect, it } from 'vitest';
import { barAfterScroll, isPart, placeLabel, positionOf, resumeTarget, SCROLL_TOLERANCE, sectionAnchor, sectionFromHash } from './place';
import type { EditionProgress } from './reading-state';

const DATE = '2026-12-05';
const progress = (change: Partial<EditionProgress>): EditionProgress => ({
  story: 0,
  section: 0,
  briefing: false,
  deepDive: false,
  at: '2026-12-05T07:30:00.000Z',
  ...change,
});

describe('isPart', () => {
  it('accepts only the two parts of an edition', () => {
    expect(isPart('briefing')).toBe(true);
    expect(isPart('deep-dive')).toBe(true);
    expect(isPart('archive')).toBe(false);
    expect(isPart(undefined)).toBe(false);
  });
});

describe('positionOf', () => {
  it('is 0 above the first story', () => {
    expect(positionOf([])).toBe(0);
    expect(positionOf([false, false, false])).toBe(0);
  });

  it('is the last story whose top has passed the reading line', () => {
    expect(positionOf([true, false, false])).toBe(1);
    expect(positionOf([true, true, true, true, false, false, false])).toBe(4);
    expect(positionOf([true, true, true])).toBe(3);
  });

  it('counts a story reached by a jump, when the ones before it were never seen passing', () => {
    expect(positionOf([false, false, false, false, true, false, false])).toBe(5);
  });
});

describe('placeLabel', () => {
  it('counts stories in a briefing and sections in a deep dive', () => {
    expect(placeLabel('briefing', 4, 7)).toBe('Story 4 of 7');
    expect(placeLabel('deep-dive', 3, 11)).toBe('Section 3 of 11');
  });

  it('names the page before the first story or section', () => {
    expect(placeLabel('briefing', 0, 7)).toBe('Briefing');
    expect(placeLabel('deep-dive', 0, 11)).toBe('Deep dive');
  });

  it('never counts past the end, or counts nothing', () => {
    expect(placeLabel('briefing', 9, 7)).toBe('Story 7 of 7');
    expect(placeLabel('deep-dive', 1, 0)).toBe('Deep dive');
  });
});

describe('barAfterScroll', () => {
  const HEADER_END = 52;
  const hidden = { shown: false, anchor: 1000 };
  const shown = { shown: true, anchor: 1000 };

  it('shows when the reader scrolls up', () => {
    expect(barAfterScroll(hidden, 1000 - SCROLL_TOLERANCE, HEADER_END)).toEqual({ shown: true, anchor: 1000 - SCROLL_TOLERANCE });
  });

  it('hides when the reader scrolls down', () => {
    expect(barAfterScroll(shown, 1000 + SCROLL_TOLERANCE, HEADER_END)).toEqual({ shown: false, anchor: 1000 + SCROLL_TOLERANCE });
  });

  it('ignores a wobble smaller than the tolerance, and keeps measuring from the same place', () => {
    expect(barAfterScroll(hidden, 1003, HEADER_END)).toBe(hidden);
    expect(barAfterScroll(hidden, 997, HEADER_END)).toBe(hidden);
    expect(barAfterScroll(shown, 1005, HEADER_END)).toBe(shown);
  });

  it('adds up a slow scroll that moves a little on every frame', () => {
    let bar = hidden;
    for (const y of [998, 996, 994, 992]) bar = barAfterScroll(bar, y, HEADER_END);
    expect(bar).toEqual({ shown: true, anchor: 992 });
  });

  it('follows the scroll while the direction stays the same', () => {
    const further = barAfterScroll(hidden, 1400, HEADER_END);
    expect(further).toEqual({ shown: false, anchor: 1400 });
    expect(barAfterScroll(further, 1390, HEADER_END).shown).toBe(true);
  });

  it('stays hidden where the site header is on screen, even when the reader scrolled up to get there', () => {
    expect(barAfterScroll(shown, HEADER_END, HEADER_END)).toEqual({ shown: false, anchor: HEADER_END });
    expect(barAfterScroll(shown, 0, HEADER_END)).toEqual({ shown: false, anchor: 0 });
    expect(barAfterScroll({ shown: false, anchor: 30 }, 10, HEADER_END)).toEqual({ shown: false, anchor: 10 });
  });

  it('returns the same object when nothing changed', () => {
    const top = { shown: false, anchor: 0 };
    expect(barAfterScroll(top, 0, HEADER_END)).toBe(top);
  });
});

describe('sectionFromHash', () => {
  it('reads the section number from the address a resume link uses', () => {
    expect(sectionFromHash(`#${sectionAnchor(3)}`)).toBe(3);
    expect(sectionFromHash('#section-11')).toBe(11);
  });

  it('ignores every other address', () => {
    expect(sectionFromHash('')).toBeNull();
    expect(sectionFromHash('#story-3')).toBeNull();
    expect(sectionFromHash('#section-three')).toBeNull();
    expect(sectionFromHash('#term-kv-cache')).toBeNull();
  });
});

describe('resumeTarget', () => {
  it('offers nothing for an edition that has never been opened', () => {
    expect(resumeTarget(null, DATE, 7)).toBeNull();
  });

  it('offers nothing while the reader is still at the top or on the first story', () => {
    expect(resumeTarget(progress({}), DATE, 7)).toBeNull();
    expect(resumeTarget(progress({ story: 1 }), DATE, 7)).toBeNull();
  });

  it('leads back to the story the reader was on', () => {
    expect(resumeTarget(progress({ story: 4 }), DATE, 7)).toEqual({ href: '#story-4', label: 'Continue at story 4' });
    expect(resumeTarget(progress({ story: 2 }), DATE, 7)).toEqual({ href: '#story-2', label: 'Continue at story 2' });
  });

  it('leads to the last story when the edition now has fewer than it did', () => {
    expect(resumeTarget(progress({ story: 7 }), DATE, 5)).toEqual({ href: '#story-5', label: 'Continue at story 5' });
  });

  it('leads to the deep dive once the briefing is finished', () => {
    expect(resumeTarget(progress({ story: 7, briefing: true }), DATE, 7)).toEqual({
      href: '/e/2026-12-05/deep-dive',
      label: 'Continue with the deep dive',
    });
    expect(resumeTarget(progress({ story: 7, briefing: true, section: 1 }), DATE, 7)?.href).toBe('/e/2026-12-05/deep-dive');
  });

  it('leads to the section of the deep dive the reader was on', () => {
    expect(resumeTarget(progress({ story: 7, briefing: true, section: 6 }), DATE, 7)).toEqual({
      href: '/e/2026-12-05/deep-dive#section-6',
      label: 'Continue with the deep dive',
    });
  });

  it('leads to the deep dive for a reader who went straight there and stopped part of the way through', () => {
    expect(resumeTarget(progress({ story: 1, section: 4 }), DATE, 7)?.href).toBe('/e/2026-12-05/deep-dive#section-4');
    // The briefing comes first when both were left unfinished.
    expect(resumeTarget(progress({ story: 3, section: 4 }), DATE, 7)?.href).toBe('#story-3');
  });

  it('offers nothing once the whole edition has been read', () => {
    expect(resumeTarget(progress({ story: 7, section: 11, briefing: true, deepDive: true }), DATE, 7)).toBeNull();
  });

  it('offers nothing for a finished deep dive with a briefing that was only glanced at', () => {
    expect(resumeTarget(progress({ story: 1, section: 11, deepDive: true }), DATE, 7)).toBeNull();
  });
});
