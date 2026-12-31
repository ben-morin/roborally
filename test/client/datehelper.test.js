// The relative timestamps and the full date behind their hover text.
import { describe, expect, it } from 'vitest';
import {
  formatAge,
  formatDate,
  formatDateTime,
  formatDuration,
  formatFullDate,
} from '../../client/helper/datehelper.ts';

describe('formatDate', () => {
  it.each([
    ['30 seconds ago', -30_000, 'second'],
    ['5 minutes ago', -5 * 60_000, 'minute'],
    ['3 hours ago', -3 * 3_600_000, 'hour'],
    ['4 days ago', -4 * 86_400_000, 'day'],
    ['2 months ago', -2 * 2_592_000_000, 'month'],
    ['2 years ago', -2 * 31_536_000_000, 'year'],
  ])('describes %s in %s units', (_label, offset, unit) => {
    const text = formatDate(Date.now() + offset);

    expect(text).toContain(unit);
    expect(text).toMatch(/ago/);
  });

  it('describes a future timestamp as upcoming', () => {
    expect(formatDate(Date.now() + 5 * 60_000)).toMatch(/in /);
  });

  it('uses the "now"-style wording for the current instant', () => {
    // numeric: 'auto' renders 0 seconds as "now" rather than "in 0 seconds".
    expect(formatDate(Date.now())).toBe('now');
  });
});

describe('formatAge', () => {
  it.each([
    ['now', 0],
    ['now', -59_000],
    ['1m', -60_000],
    ['59m', -(59 * 60_000 + 50_000)],
    ['3h', -3 * 3_600_000],
    ['4d', -4 * 86_400_000],
    ['7mo', -7 * 2_592_000_000],
    ['2y', -2 * 31_536_000_000],
  ])('reads %s', (text, offset) => {
    expect(formatAge(Date.now() + offset)).toBe(text);
  });

  it('reads a line from a server clock ahead of this one as new', () => {
    expect(formatAge(Date.now() + 5_000)).toBe('now');
  });
});

describe('formatFullDate', () => {
  it('names the weekday, the year and the time', () => {
    const text = formatFullDate(new Date(2026, 5, 26, 15, 23).getTime());

    expect(text).toContain('2026');
    expect(text).toMatch(/Friday/);
    expect(text).toMatch(/3:23|15:23/);
  });
});

describe('formatDateTime', () => {
  it('has the date and the time', () => {
    const text = formatDateTime(new Date(2026, 11, 3, 16, 12).getTime());

    expect(text).toContain('2026');
    expect(text).toContain('12');
  });
});

describe('formatDuration', () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;

  it.each([
    [0, 'under a minute'],
    [MINUTE - 1, 'under a minute'],
    [MINUTE, '1 minute'],
    [59.9 * MINUTE, '59 minutes'],
    [HOUR, '1 hour'],
    [HOUR + 23 * MINUTE, '1 hour 23 minutes'],
    [25 * HOUR + 5 * MINUTE, '1 day 1 hour'],
    [48 * HOUR + 5 * MINUTE, '2 days'],
  ])('%d ms reads %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
