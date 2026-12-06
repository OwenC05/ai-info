import { describe, expect, it } from 'vitest';
import type { EditionProgress } from './reading-state';
import { quantity } from './quantity';
import { endState, readMark } from './reading-words';

const progress = (change: Partial<EditionProgress> = {}): EditionProgress => ({
  story: 0,
  section: 0,
  briefing: false,
  deepDive: false,
  at: '2026-12-05T07:30:00.000Z',
  ...change,
});

/** The strings keep a number beside its noun with non-breaking spaces. The tests read more easily without them. */
const plain = (text: string | null) => text?.replaceAll(' ', ' ') ?? null;

describe('a number and what it counts', () => {
  it('stays on one line', () => {
    expect(quantity(25, 'minute')).toBe('25 minutes');
    expect(quantity(1, 'minute')).toBe('1 minute');
    expect(quantity(7, 'story', 'stories')).toBe('7 stories');
    expect(quantity(1, 'story', 'stories')).toBe('1 story');
    expect(quantity(0, 'concept')).toBe('0 concepts');
  });
});

describe('the read mark in the archive', () => {
  it('is absent for an edition that was never opened', () => {
    expect(readMark(null, 7)).toBeNull();
    expect(readMark(undefined, 7)).toBeNull();
  });

  it('says "Read" once the briefing and the deep dive are both finished', () => {
    expect(readMark(progress({ story: 7, section: 5, briefing: true, deepDive: true }), 7)).toBe('Read');
  });

  it('says which story the reader is on while the briefing is unfinished', () => {
    expect(plain(readMark(progress({ story: 4 }), 7))).toBe('Story 4 of 7');
    // The deep dive being finished does not make the briefing finished.
    expect(plain(readMark(progress({ story: 4, deepDive: true }), 7))).toBe('Story 4 of 7');
    expect(readMark(progress({ story: 4 }), 7)).toBe('Story 4 of 7');
  });

  it('never names a story the edition does not have', () => {
    expect(plain(readMark(progress({ story: 9 }), 7))).toBe('Story 7 of 7');
  });

  it('says the briefing is read while the deep dive is not finished', () => {
    expect(readMark(progress({ story: 7, briefing: true }), 7)).toBe('Briefing read');
    expect(readMark(progress({ story: 7, briefing: true, section: 2 }), 7)).toBe('Briefing read');
  });

  it('covers an edition whose deep dive was opened first', () => {
    expect(readMark(progress({ deepDive: true, section: 5 }), 7)).toBe('Deep dive read');
    expect(readMark(progress({ section: 2 }), 7)).toBe('Opened');
    expect(readMark(progress(), 7)).toBe('Opened');
  });
});

describe('the end of an edition', () => {
  it('says nothing about reading when nothing is stored', () => {
    expect(endState(null, 7)).toEqual({ status: null, resume: null, briefingLink: 'Back to the briefing' });
  });

  it('points back to the story the reader stopped at', () => {
    const state = endState(progress({ story: 4 }), 7);
    expect(plain(state.status)).toBe('You stopped at story 4 of 7 in the briefing.');
    expect(state.resume).toBe(4);
    expect(plain(state.briefingLink)).toBe('Back to story 4');
  });

  it('keeps the story within the edition', () => {
    expect(endState(progress({ story: 12 }), 7).resume).toBe(7);
  });

  it('offers the briefing to a reader who went straight to the deep dive', () => {
    expect(endState(progress({ section: 5, deepDive: true }), 7)).toEqual({
      status: 'You have not read the briefing yet.',
      resume: null,
      briefingLink: 'Read the briefing',
    });
  });

  it('confirms what has been read', () => {
    expect(endState(progress({ story: 7, briefing: true }), 7)).toEqual({
      status: 'You have read the briefing.',
      resume: null,
      briefingLink: 'Back to the briefing',
    });
    expect(endState(progress({ story: 7, section: 5, briefing: true, deepDive: true }), 7).status).toBe('You have read the briefing and the deep dive.');
  });
});
