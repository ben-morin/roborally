// The stats card's texts and sizes: numbers and week labels as they read, and how long each bar
// is. No React, no Meteor, no DOM.

// One locale for every reader, because the words around these are English.
const LOCALE = 'en-US';
const whole = new Intl.NumberFormat(LOCALE);
const oneDecimal = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
// UTC, as the weeks are: local time west of Greenwich would name the Sunday before.
const day = new Intl.DateTimeFormat(LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** `4,738` */
export function formatCount(value: number): string {
  return whole.format(value);
}

/** `3.4`, and `3.0` for a whole number, since it is an average. */
export function formatAverage(value: number): string {
  return oneDecimal.format(value);
}

/** `1 round`, `1,041 rounds` */
export function countOf(value: number, one: string, many: string): string {
  return `${formatCount(value)} ${value === 1 ? one : many}`;
}

/** Whole percentages that add up to 100, or all 0 when there is nothing to share out. */
export function percentages(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return counts.map(() => 0);

  const shares = counts.map((count) => Math.floor((count * 100) / total));
  const missing = 100 - shares.reduce((sum, share) => sum + share, 0);
  // The points lost to rounding down go to the largest remainders.
  counts
    .map((count, index) => ({ index, remainder: (count * 100) % total }))
    .sort((a, b) => b.remainder - a.remainder)
    .slice(0, missing)
    .forEach(({ index }) => shares[index]++);
  return shares;
}

/** Each count as a whole percent of the highest. */
export function barWidths(counts: readonly number[]): number[] {
  const highest = Math.max(0, ...counts);
  return counts.map((count) => (highest > 0 ? Math.round((count / highest) * 100) : 0));
}

export interface Week {
  /** The week's Monday, 00:00 UTC, in epoch milliseconds. */
  start: number;
  games: number;
}

export interface WeekBar extends Week {
  /** `Oct 5` */
  label: string;
  /** In pixels. */
  height: number;
  /** Whether the number stands over the bar: the current week and, unless next to it, the busiest. */
  numbered: boolean;
}

const TALLEST_BAR = 49;
// A week with a game never looks like one with none.
const SHORTEST_BAR = 2;

export function weekBars(weeks: readonly Week[]): WeekBar[] {
  const highest = Math.max(0, ...weeks.map((week) => week.games));
  // The latest of a tie.
  const busiest = highest > 0 ? weeks.findLastIndex((week) => week.games === highest) : -1;
  const current = weeks.length - 1;
  return weeks.map((week, index) => ({
    ...week,
    label: day.format(week.start),
    height:
      week.games > 0 ? Math.max(SHORTEST_BAR, Math.round((week.games / highest) * TALLEST_BAR)) : 0,
    // Two numbers side by side would overlap in a narrow card.
    numbered: index === current || (index === busiest && index !== current - 1),
  }));
}

/** The chart in words, for a reader who cannot see it. */
export function weeksSummary(weeks: readonly Week[]): string {
  const counts = weeks.map((week) => formatCount(week.games)).join(', ');
  return `Games per week for the last ${weeks.length} weeks, oldest first: ${counts}. The last week is not over.`;
}
