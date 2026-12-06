import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  editionNotice,
  isPastPublishing,
  londonClock,
  londonDay,
  newestAfterCheck,
  newestFrom,
  noticeText,
  savedCopyFrom,
} from './edition-day';

const at = (iso: string) => new Date(iso);

describe('londonClock', () => {
  it('is the same as UTC in winter', () => {
    expect(londonClock(at('2026-12-05T06:59:59Z'))).toEqual({ day: '2026-12-05', hour: 6 });
    expect(londonClock(at('2026-12-05T07:00:00Z'))).toEqual({ day: '2026-12-05', hour: 7 });
    expect(londonClock(at('2026-12-05T23:59:00Z'))).toEqual({ day: '2026-12-05', hour: 23 });
  });

  it('is an hour ahead of UTC in summer', () => {
    expect(londonClock(at('2026-07-01T05:59:59Z'))).toEqual({ day: '2026-07-01', hour: 6 });
    expect(londonClock(at('2026-07-01T06:00:00Z'))).toEqual({ day: '2026-07-01', hour: 7 });
  });

  it('changes day at midnight in London, not in UTC', () => {
    expect(londonDay(at('2026-07-01T22:59:00Z'))).toBe('2026-07-01');
    expect(londonDay(at('2026-07-01T23:00:00Z'))).toBe('2026-07-02');
    expect(londonDay(at('2026-12-05T23:59:00Z'))).toBe('2026-12-05');
    expect(londonDay(at('2026-12-06T00:00:00Z'))).toBe('2026-12-06');
  });

  it('reads midnight as hour 0', () => {
    expect(londonClock(at('2026-12-06T00:00:00Z')).hour).toBe(0);
    expect(londonClock(at('2026-07-01T23:00:00Z')).hour).toBe(0);
  });

  it('follows the clocks on the days they change', () => {
    // Clocks go forward at 01:00 UTC on 29 March 2026 and back at 01:00 UTC on 25 October 2026.
    expect(londonClock(at('2026-03-29T00:59:00Z')).hour).toBe(0);
    expect(londonClock(at('2026-03-29T01:00:00Z')).hour).toBe(2);
    expect(londonClock(at('2026-10-25T00:59:00Z')).hour).toBe(1);
    expect(londonClock(at('2026-10-25T01:00:00Z')).hour).toBe(1);
    expect(londonClock(at('2026-10-25T02:00:00Z')).hour).toBe(2);
  });
});

describe('isPastPublishing', () => {
  it('turns at 07:00 London time in winter', () => {
    expect(isPastPublishing(at('2026-12-05T06:59:00Z'))).toBe(false);
    expect(isPastPublishing(at('2026-12-05T07:00:00Z'))).toBe(true);
  });

  it('turns at 07:00 London time in summer, which is 06:00 UTC', () => {
    expect(isPastPublishing(at('2026-07-01T05:59:00Z'))).toBe(false);
    expect(isPastPublishing(at('2026-07-01T06:00:00Z'))).toBe(true);
  });

  it('is false again after midnight', () => {
    expect(isPastPublishing(at('2026-12-06T00:30:00Z'))).toBe(false);
    expect(isPastPublishing(at('2026-07-01T23:30:00Z'))).toBe(false);
  });
});

describe('daysBetween', () => {
  it('counts calendar days, across months, years and clock changes', () => {
    expect(daysBetween('2026-12-05', '2026-12-05')).toBe(0);
    expect(daysBetween('2026-12-04', '2026-12-05')).toBe(1);
    expect(daysBetween('2026-11-28', '2026-12-05')).toBe(7);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(daysBetween('2026-12-05', '2026-12-04')).toBe(-1);
  });
});

describe('savedCopyFrom', () => {
  it('is null for a page that came from the network', () => {
    expect(savedCopyFrom(undefined)).toBeNull();
    expect(savedCopyFrom([])).toBeNull();
    expect(savedCopyFrom([{ name: 'cdn-cache', description: 'HIT' }])).toBeNull();
  });

  it('reads when the copy was saved and why it was used', () => {
    const saved = { name: 'saved-copy', description: '2026-12-05T07:12:03.000Z' };
    expect(savedCopyFrom([saved, { name: 'saved-because', description: 'slow' }])).toEqual({ at: '2026-12-05T07:12:03.000Z', why: 'slow' });
    expect(savedCopyFrom([saved, { name: 'saved-because', description: 'offline' }])).toEqual({ at: '2026-12-05T07:12:03.000Z', why: 'offline' });
    expect(savedCopyFrom([saved])).toEqual({ at: '2026-12-05T07:12:03.000Z', why: 'offline' });
  });

  it('keeps the mark when the time is missing or unreadable', () => {
    expect(savedCopyFrom([{ name: 'saved-copy', description: '' }])).toEqual({ at: null, why: 'offline' });
    expect(savedCopyFrom([{ name: 'saved-copy', description: 'soon' }])).toEqual({ at: null, why: 'offline' });
  });
});

describe('newestFrom', () => {
  it('reads the date the server gives', () => {
    expect(newestFrom({ date: '2026-12-05' })).toBe('2026-12-05');
    expect(newestFrom({ date: null })).toBeNull();
  });

  it('treats anything else as no answer', () => {
    expect(newestFrom(null)).toBeUndefined();
    expect(newestFrom('2026-12-05')).toBeUndefined();
    expect(newestFrom({})).toBeUndefined();
    expect(newestFrom({ date: 'today' })).toBeUndefined();
    expect(newestFrom({ date: 20261205 })).toBeUndefined();
  });
});

describe('newestAfterCheck', () => {
  it('takes the server’s answer when there is one', () => {
    expect(newestAfterCheck(undefined, '2026-12-05', '2026-12-05')).toBe('2026-12-05');
    expect(newestAfterCheck('2026-12-05', null, '2026-12-05')).toBeNull();
  });

  it('keeps a newer edition in mind when the server cannot be reached again', () => {
    expect(newestAfterCheck('2026-12-05', undefined, '2026-12-04')).toBe('2026-12-05');
    expect(newestAfterCheck('2026-12-05', undefined, null)).toBe('2026-12-05');
  });

  it('forgets "nothing newer" when the server cannot be reached again, because that may no longer be true', () => {
    expect(newestAfterCheck('2026-12-05', undefined, '2026-12-05')).toBeUndefined();
    expect(newestAfterCheck(null, undefined, null)).toBeUndefined();
    expect(newestAfterCheck(undefined, undefined, '2026-12-05')).toBeUndefined();
  });
});

describe('editionNotice', () => {
  const morning = at('2026-12-05T07:30:00Z');
  const fresh = { now: morning, built: '2026-12-05', newest: '2026-12-05', saved: null, home: true };
  const copy = { at: '2026-12-04T07:12:00.000Z', why: 'offline' as const };

  it('says nothing when the page is today’s edition, fresh from the network', () => {
    expect(editionNotice(fresh)).toBeNull();
    expect(editionNotice({ ...fresh, home: false })).toBeNull();
  });

  it('says nothing until the server has answered', () => {
    expect(editionNotice({ ...fresh, built: '2026-12-04', newest: undefined })).toBeNull();
  });

  it('announces an edition newer than the app was built with, on any page', () => {
    expect(editionNotice({ ...fresh, built: '2026-12-04' })).toEqual({ kind: 'new' });
    expect(editionNotice({ ...fresh, built: '2026-12-04', home: false })).toEqual({ kind: 'new' });
    expect(editionNotice({ ...fresh, built: null })).toEqual({ kind: 'new' });
  });

  it('does not call an older edition new', () => {
    expect(editionNotice({ ...fresh, newest: '2026-12-04' })).toBeNull();
    expect(editionNotice({ ...fresh, newest: null })).toBeNull();
  });

  it('says the page is a saved copy until the server answers', () => {
    expect(editionNotice({ ...fresh, built: '2026-12-04', newest: undefined, saved: copy })).toEqual({ kind: 'saved', copy });
    expect(editionNotice({ ...fresh, built: '2026-12-04', newest: undefined, saved: copy, home: false })).toEqual({ kind: 'saved', copy });
  });

  it('prefers the new edition to the saved copy once the server answers', () => {
    expect(editionNotice({ ...fresh, built: '2026-12-04', saved: copy })).toEqual({ kind: 'new' });
  });

  it('drops the saved-copy notice when the server has nothing newer', () => {
    expect(editionNotice({ ...fresh, saved: { at: '2026-12-05T07:12:00.000Z', why: 'slow' } })).toBeNull();
  });

  it('says today’s edition is late only on the home page, after 07:00, once the server has nothing newer', () => {
    const late = { ...fresh, built: '2026-12-04', newest: '2026-12-04' };
    expect(editionNotice(late)).toEqual({ kind: 'not-yet', latest: '2026-12-04' });
    expect(editionNotice({ ...late, home: false })).toBeNull();
    expect(editionNotice({ ...late, now: at('2026-12-05T06:59:00Z') })).toBeNull();
    expect(editionNotice({ ...late, newest: undefined })).toBeNull();
    expect(editionNotice({ ...late, built: null, newest: null })).toBeNull();
  });

  it('judges lateness by the London day in summer too', () => {
    const late = { ...fresh, built: '2026-06-30', newest: '2026-06-30' };
    // 06:59 and 07:00 on 1 July in London.
    expect(editionNotice({ ...late, now: at('2026-07-01T05:59:00Z') })).toBeNull();
    expect(editionNotice({ ...late, now: at('2026-07-01T06:00:00Z') })).toEqual({ kind: 'not-yet', latest: '2026-06-30' });
    // 00:30 on 2 July in London, though still 1 July in UTC: too early to expect the edition for 2 July.
    expect(editionNotice({ ...late, built: '2026-07-01', newest: '2026-07-01', now: at('2026-07-01T23:30:00Z') })).toBeNull();
    // 23:30 on 1 July in London: the edition for 1 July is the one on screen.
    expect(editionNotice({ ...late, built: '2026-07-01', newest: '2026-07-01', now: at('2026-07-01T22:30:00Z') })).toBeNull();
  });
});

describe('noticeText', () => {
  const now = at('2026-12-05T08:00:00Z');

  it('announces a new edition', () => {
    expect(noticeText({ kind: 'new' }, now)).toBe('A new edition is out.');
  });

  it('says how old a saved copy is', () => {
    const saved = (savedAt: string | null, why: 'offline' | 'slow' = 'offline') => noticeText({ kind: 'saved', copy: { at: savedAt, why } }, now);
    expect(saved('2026-12-05T07:12:00Z')).toBe("You're offline. This copy was saved at 07:12.");
    expect(saved('2026-12-04T07:12:00Z')).toBe("You're offline. This copy was saved yesterday at 07:12.");
    expect(saved('2026-11-28T07:12:00Z')).toBe("You're offline. This copy was saved on 28 November.");
    expect(saved(null)).toBe("You're offline. This is a saved copy.");
    expect(saved('2026-12-05T07:12:00Z', 'slow')).toBe('The connection is slow. This copy was saved at 07:12.');
  });

  it('gives the saved time as London reads it in summer', () => {
    const summer = at('2026-07-01T08:00:00Z');
    expect(noticeText({ kind: 'saved', copy: { at: '2026-07-01T06:12:00Z', why: 'offline' } }, summer)).toBe("You're offline. This copy was saved at 07:12.");
    // 23:30 UTC on 30 June is 00:30 on 1 July in London: today, not yesterday.
    expect(noticeText({ kind: 'saved', copy: { at: '2026-06-30T23:30:00Z', why: 'offline' } }, summer)).toBe("You're offline. This copy was saved at 00:30.");
  });

  it('names the day of the edition that is on screen instead of today’s', () => {
    const late = (latest: string) => noticeText({ kind: 'not-yet', latest }, now);
    expect(late('2026-12-04')).toBe("Today's edition isn't out yet. This is Friday's.");
    expect(late('2026-11-29')).toBe("Today's edition isn't out yet. This is Sunday's.");
    // A week or more back, a weekday alone would be taken for the wrong day.
    expect(late('2026-11-28')).toBe("Today's edition isn't out yet. This one is from 28 November.");
  });
});
