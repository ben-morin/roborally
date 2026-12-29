// @vitest-environment jsdom
// The stats card: two tabs over one document. Whether the hidden panel keeps its room is the
// stylesheet's, so here it is only the class; the browser proves the rest.
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StatsCard } from '../../client/views/ranking/StatsCard.tsx';
import { Stats, STATS_ID } from '../../collections/stats.ts';
import type { StatsDoc } from '../../collections/stats.ts';
import { resetFakeCollections } from '../setup.js';
import { resetSubscriptions, subscriptions_ } from '../stubs/react-meteor-data.js';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const GAMES = [4, 6, 5, 8, 7, 9, 6, 10, 12, 9, 14, 11];

const FULL: StatsDoc = {
  _id: STATS_ID,
  players: 186,
  games: 412,
  robotsPerGame: 3.4,
  rounds: 4738,
  flags: 2904,
  robotsDestroyed: 2316,
  friendliestBoard: { boardName: 'island_hop', share: 0.8213 },
  deadliestBoard: { boardName: 'death_trap', destroyedPerGame: 7.0833 },
  longestGame: { boardName: 'flag_fry', rounds: 41 },
  mostDestroyed: { userId: 'u1', name: 'sprocket', destroyed: 94 },
  weeks: GAMES.map((games, i) => ({ start: Date.UTC(2026, 9, 5) + i * WEEK_MS, games })),
  endings: { flag: 64, lastRobot: 23, nobody: 13 },
  topBoards: [
    { boardName: 'risky_exchange', games: 88 },
    { boardName: 'dizzy_dash', games: 61 },
    { boardName: 'checkmate', games: 1 },
  ],
  builtAt: Date.UTC(2026, 11, 23),
};

beforeEach(() => {
  resetFakeCollections();
  resetSubscriptions();
});
afterEach(cleanup);

async function show(changes: Partial<StatsDoc> = {}) {
  await Stats.insertAsync({ ...FULL, ...changes });
  return render(<StatsCard />);
}

const tab = (name: string) => screen.getByRole('tab', { name });
const panel = (name: string) => screen.getByRole('tabpanel', { name });
/** Each item of the list under a heading, one string per text: ["Longest game on", "Flag Fry", …]. */
function rows(heading: string) {
  const list = screen.getByRole('heading', { name: heading }).nextElementSibling as HTMLElement; // an element of HTML
  return within(list)
    .getAllByRole('listitem')
    .map((row) => {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      const texts: (string | null)[] = [];
      while (walker.nextNode()) texts.push(walker.currentNode.textContent);
      return texts;
    });
}

function expectShown(shown: string, hidden: string) {
  expect(tab(shown)).toHaveAttribute('aria-selected', 'true');
  expect(tab(hidden)).toHaveAttribute('aria-selected', 'false');
  expect(panel(shown)).not.toHaveClass('invisible');
  expect(panel(hidden)).toHaveClass('invisible');
}

describe('StatsCard', () => {
  it('asks for its feed, and says nothing about games until the document is here', () => {
    render(<StatsCard />);

    expect(subscriptions_()).toEqual([['stats']]);
    expect(screen.getByRole('heading', { name: 'Stats' })).toBeVisible();
    expect(screen.queryByText('No games finished yet.')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('is one sentence while no game counts', async () => {
    await show({ games: 0 });

    expect(screen.getByText('No games finished yet.')).toBeVisible();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('opens on Numbers, and a click shows Trends in its own panel', async () => {
    await show();
    expectShown('Numbers', 'Trends');
    for (const name of ['Numbers', 'Trends']) {
      expect(panel(name)).toHaveAttribute('id', tab(name).getAttribute('aria-controls'));
    }

    await userEvent.click(tab('Trends'));

    expectShown('Trends', 'Numbers');
  });

  it('changes tabs with the arrow keys', async () => {
    await show();
    tab('Numbers').focus();

    await userEvent.keyboard('{ArrowRight}');
    expectShown('Trends', 'Numbers');
    expect(tab('Trends')).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    expectShown('Numbers', 'Trends');
  });

  describe('Numbers', () => {
    const tiles = () =>
      within(within(panel('Numbers')).getAllByRole('list')[0])
        .getAllByRole('listitem')
        .map((tile) => [...tile.children].map((part) => part.textContent).join(' '));

    it('has six tiles', async () => {
      await show();

      expect(tiles()).toEqual([
        '186 players',
        '412 games played',
        '3.4 robots per game',
        '4,738 rounds played',
        '2,904 flags touched',
        '2,316 robots destroyed',
      ]);
    });

    it('has four records', async () => {
      await show();

      expect(rows('Records')).toEqual([
        ['Friendliest board', 'Island Hop', '82% of flags touched'],
        ['Deadliest board', 'Death Trap', '7.1 robots lost per game'],
        ['Longest game on', 'Flag Fry', '41 rounds'],
        ['Most destroyed player', 'sprocket', '94 robots lost'],
      ]);
    });

    it('says one of a thing in the singular', async () => {
      await show({
        players: 1,
        games: 1,
        rounds: 1,
        flags: 1,
        robotsDestroyed: 1,
        longestGame: { boardName: 'flag_fry', rounds: 1 },
        mostDestroyed: { userId: 'u1', name: 'sprocket', destroyed: 1 },
      });

      expect(tiles()).toEqual([
        '1 player',
        '1 game played',
        '3.4 robots per game',
        '1 round played',
        '1 flag touched',
        '1 robot destroyed',
      ]);
      expect(rows('Records').slice(2)).toEqual([
        ['Longest game on', 'Flag Fry', '1 round'],
        ['Most destroyed player', 'sprocket', '1 robot lost'],
      ]);
    });

    it('keeps the row of a board record that has too few games, with a dash', async () => {
      await show({ friendliestBoard: null, deadliestBoard: null });

      expect(rows('Records').slice(0, 2)).toEqual([
        ['Friendliest board', '–', 'not enough data'],
        ['Deadliest board', '–', 'not enough data'],
      ]);
      for (const dash of screen.getAllByText('–')) {
        expect(dash).toHaveAttribute('aria-hidden', 'true');
      }
    });

    it('lets one of the two boards be missing alone', async () => {
      await show({ friendliestBoard: null });

      expect(rows('Records').slice(0, 2)).toEqual([
        ['Friendliest board', '–', 'not enough data'],
        ['Deadliest board', 'Death Trap', '7.1 robots lost per game'],
      ]);
    });

    it('has no row for a longest game or a player that is not there', async () => {
      await show({ longestGame: null, mostDestroyed: null });

      expect(rows('Records').map(([label]) => label)).toEqual([
        'Friendliest board',
        'Deadliest board',
      ]);
    });

    it('shows the name the player has now', async () => {
      await Meteor.users.insertAsync({ _id: 'u1', profile: { name: 'cogsworth' } });
      await show();

      expect(rows('Records')[3]).toEqual(['Most destroyed player', 'cogsworth', '94 robots lost']);
    });

    it('has a name for a board that is gone', async () => {
      await show({ longestGame: { boardName: 'no_such_board', rounds: 41 } });

      expect(rows('Records')[2]).toEqual(['Longest game on', 'Board not available', '41 rounds']);
    });
  });

  describe('Trends', () => {
    it('draws the weeks as one picture that says its numbers', async () => {
      await show();

      const chart = screen.getByRole('img');
      expect(chart).toHaveAccessibleName(expect.stringContaining(GAMES.join(', ')));
      const titles = [...chart.querySelectorAll('[title]')].map((bar) => bar.getAttribute('title'));
      expect(titles).toHaveLength(12);
      expect(titles[0]).toBe('Week of Oct 5: 4 games');
      expect(titles[11]).toBe('Week of Dec 21: 11 games');
      // Numbers over the busiest week and the current one only, then the axis.
      expect(chart).toHaveTextContent(/^1411Oct 5This week$/);
    });

    it('shares out how games end, and lists the favorite boards', async () => {
      await show();

      expect(rows('How games end')).toEqual([
        ['Reached the last flag', '64%'],
        ['Last robot left', '23%'],
        ['Nobody won', '13%'],
      ]);
      expect(rows('Favorite boards')).toEqual([
        ['Risky Exchange', '88 games'],
        ['Dizzy Dash', '61 games'],
        ['Checkmate', '1 game'],
      ]);
    });

    it('has no NaN when no ending is known', async () => {
      const { container } = await show({ endings: { flag: 0, lastRobot: 0, nobody: 0 } });

      expect(rows('How games end').map(([, share]) => share)).toEqual(['0%', '0%', '0%']);
      expect(container.innerHTML).not.toContain('NaN');
    });
  });
});
