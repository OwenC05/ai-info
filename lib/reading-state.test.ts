import { describe, expect, it } from 'vitest';
import { isFinished, parseReadingState, withProgress } from './reading-state';

const NOW = '2026-12-05T07:30:00.000Z';

describe('parseReadingState', () => {
  it('is empty when nothing is stored or the stored text is not usable', () => {
    expect(parseReadingState(null)).toEqual({});
    expect(parseReadingState('')).toEqual({});
    expect(parseReadingState('not json')).toEqual({});
    expect(parseReadingState('[1,2]')).toEqual({});
    expect(parseReadingState('"text"')).toEqual({});
  });

  it('keeps well-formed entries and repairs the fields of damaged ones', () => {
    const stored = JSON.stringify({
      '2026-12-05': { story: 4, section: 0, briefing: false, deepDive: false, at: NOW },
      '2026-12-04': { story: -2, section: 'three', briefing: 'yes', deepDive: true },
      'not-a-date': { story: 1 },
      '2026-12-03': null,
    });
    expect(parseReadingState(stored)).toEqual({
      '2026-12-05': { story: 4, section: 0, briefing: false, deepDive: false, at: NOW },
      '2026-12-04': { story: 0, section: 0, briefing: false, deepDive: true, at: '' },
    });
  });
});

describe('withProgress', () => {
  it('starts an edition from nothing', () => {
    expect(withProgress({}, '2026-12-05', { story: 2 }, NOW)).toEqual({
      '2026-12-05': { story: 2, section: 0, briefing: false, deepDive: false, at: NOW },
    });
  });

  it('moves the place the reader was last on, forwards or backwards', () => {
    const at4 = withProgress({}, '2026-12-05', { story: 4 }, NOW);
    expect(withProgress(at4, '2026-12-05', { story: 2 }, NOW)['2026-12-05']?.story).toBe(2);
    expect(withProgress(at4, '2026-12-05', { section: 3 }, NOW)['2026-12-05']).toMatchObject({ story: 4, section: 3 });
  });

  it('never undoes a finished briefing or deep dive', () => {
    const done = withProgress({}, '2026-12-05', { briefing: true, deepDive: true }, NOW);
    const later = withProgress(done, '2026-12-05', { briefing: false, deepDive: false, story: 1 }, NOW);
    expect(later['2026-12-05']).toMatchObject({ briefing: true, deepDive: true, story: 1 });
  });

  it('returns the same object when nothing changed, so watchers are not woken for nothing', () => {
    const state = withProgress({}, '2026-12-05', { story: 3 }, NOW);
    expect(withProgress(state, '2026-12-05', { story: 3 }, '2026-12-05T08:00:00.000Z')).toBe(state);
    expect(withProgress(state, 'yesterday', { story: 1 }, NOW)).toBe(state);
  });

  it('keeps other editions and drops the oldest beyond about six months', () => {
    let state = withProgress({}, '2026-12-04', { story: 7, briefing: true }, NOW);
    state = withProgress(state, '2026-12-05', { story: 1 }, NOW);
    expect(Object.keys(state)).toEqual(['2026-12-04', '2026-12-05']);

    let many = {};
    for (let day = 0; day < 200; day += 1) {
      const date = new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);
      many = withProgress(many, date, { story: 1 }, NOW);
    }
    const dates = Object.keys(many);
    expect(dates).toHaveLength(180);
    expect(dates[0]).toBe('2026-01-21');
    expect(dates.at(-1)).toBe('2026-07-19');
  });
});

describe('isFinished', () => {
  it('needs both the briefing and the deep dive', () => {
    expect(isFinished(null)).toBe(false);
    expect(isFinished({ story: 7, section: 0, briefing: true, deepDive: false, at: NOW })).toBe(false);
    expect(isFinished({ story: 7, section: 11, briefing: true, deepDive: true, at: NOW })).toBe(true);
  });
});
