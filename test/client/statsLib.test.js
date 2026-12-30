// The stats card's texts and bar sizes.
import { describe, expect, it } from 'vitest';
import {
  barWidths,
  countOf,
  formatAverage,
  formatCount,
  percentages,
  weekBars,
  weeksSummary,
} from '../../client/lib/stats.ts';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const OCT_5 = Date.UTC(2026, 9, 5);
const weeks = (...games) => games.map((n, i) => ({ start: OCT_5 + i * WEEK_MS, games: n }));

describe('the numbers', () => {
  it('groups thousands, and gives an average one decimal always', () => {
    expect([0, 186, 4738, 1234567].map(formatCount)).toEqual(['0', '186', '4,738', '1,234,567']);
    expect([3, 3.4, 7.083].map(formatAverage)).toEqual(['3.0', '3.4', '7.1']);
  });

  it('has a singular for one, and only for one', () => {
    expect([0, 1, 2, 1041].map((n) => countOf(n, 'round', 'rounds'))).toEqual([
      '0 rounds',
      '1 round',
      '2 rounds',
      '1,041 rounds',
    ]);
  });
});

describe('percentages', () => {
  it.each([
    [
      [64, 23, 13],
      [64, 23, 13],
    ],
    [
      [1, 1, 1],
      [34, 33, 33],
    ],
    // Rounded one by one these are 17, 17 and 67.
    [
      [1, 1, 4],
      [17, 17, 66],
    ],
    // And these 13, 13 and 75.
    [
      [1, 1, 6],
      [13, 12, 75],
    ],
    [
      [0, 5, 0],
      [0, 100, 0],
    ],
    [
      [0, 0, 0],
      [0, 0, 0],
    ],
  ])('%j is %j', (counts, shares) => {
    expect(percentages(counts)).toEqual(shares);
  });

  it('adds up to 100 whatever the counts', () => {
    for (let a = 0; a < 12; a++) {
      for (let b = 0; b < 12; b++) {
        const shares = percentages([a, b, 7]);
        expect(shares[0] + shares[1] + shares[2]).toBe(100);
      }
    }
  });
});

describe('barWidths', () => {
  it('measures each count against the highest', () => {
    expect(barWidths([88, 61, 47])).toEqual([100, 69, 53]);
    expect(barWidths([])).toEqual([]);
    expect(barWidths([0])).toEqual([0]);
  });
});

describe('weekBars', () => {
  it('names each week by its Monday in UTC, wherever the reader is', () => {
    const zone = process.env.TZ;
    // Midnight UTC is still the Sunday there.
    process.env.TZ = 'America/Los_Angeles';
    try {
      expect(new Date(OCT_5).getDate()).toBe(4);
      expect(weekBars(weeks(1, 1)).map((week) => week.label)).toEqual(['Oct 5', 'Oct 12']);
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('makes the busiest week the tallest, and never hides a week that has a game', () => {
    expect(weekBars(weeks(7, 14, 0)).map((week) => week.height)).toEqual([25, 49, 0]);
    expect(weekBars(weeks(1, 200)).map((week) => week.height)).toEqual([2, 49]);
  });

  it('numbers the current week, and the busiest, the latest of a tie, unless they are neighbors', () => {
    const numbered = (...games) => weekBars(weeks(...games)).map((week) => week.numbered);

    expect(numbered(4, 14, 3, 11)).toEqual([false, true, false, true]);
    expect(numbered(9, 9, 1, 2)).toEqual([false, true, false, true]);
    expect(numbered(4, 14, 11)).toEqual([false, false, true]);
    expect(numbered(2, 4, 9)).toEqual([false, false, true]);
    expect(numbered(0, 0, 0)).toEqual([false, false, true]);
  });

  it('draws nothing, not NaN, for weeks with no games', () => {
    expect(weekBars(weeks(0, 0)).map((week) => week.height)).toEqual([0, 0]);
  });
});

it('says every week in words', () => {
  expect(weeksSummary(weeks(4, 0, 11))).toBe(
    'Games per week for the last 3 weeks, oldest first: 4, 0, 11. The last week is not over.'
  );
});
