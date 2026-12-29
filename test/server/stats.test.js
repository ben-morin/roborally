// The site's numbers for the ranking page. `computeStats` holds every counting rule and
// reads no database, so most of this hands it plain rows; the last block runs the real build.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '../helpers/server.js';
import { resetFakeCollections, runStartup } from '../setup.js';
import { runCronJob } from '../stubs/synced-cron.js';
import { insertGame, insertPlayer } from '../helpers/fixtures.js';
import { BoardBox } from '../../both/board_box.ts';
import { Games } from '../../collections/games.ts';
import { Stats } from '../../collections/stats.ts';
import { buildStats, computeStats } from '../../server/stats.ts';

const DAY = 24 * 60 * 60 * 1000;
const WEEK = 7 * DAY;
// A Tuesday, and the Monday 00:00 UTC its week began.
const NOW = Date.UTC(2026, 11, 29, 14, 30);
const MONDAY = Date.UTC(2026, 11, 28);

// default has 3 flags, twister 4, checkmate 2.
const finished = (_id, extra = {}) => ({
  _id,
  boardName: 'default',
  programRound: 5,
  ranked: true,
  started: true,
  stopped: NOW,
  winner: 'Nobody',
  ...extra,
});
const wonBy = (userId) => ({ winner: userId, winnerUserId: userId });
const seat = (gameId, userId, extra = {}) => ({
  gameId,
  userId,
  lives: 3,
  visited_checkpoints: 0,
  ...extra,
});
const account = (_id, name = _id) => ({ _id, profile: { name } });
const compute = ({ games = [], seats = [], accounts = [] }) =>
  computeStats(games, seats, accounts, NOW);

// `count` finished games on one board, each with one seat like `extra`.
const onBoard = (boardName, count, extra = {}) => {
  const games = Array.from({ length: count }, (_, i) =>
    finished(`${boardName}${i}`, { boardName })
  );
  return { games, seats: games.map((game) => seat(game._id, 'ann', extra)) };
};
const together = (...parts) =>
  compute({
    games: parts.flatMap((part) => part.games),
    seats: parts.flatMap((part) => part.seats),
  });

describe('with no games', () => {
  it('has zeros, null records and twelve empty weeks', () => {
    const stats = compute({ accounts: [account('ann')] });

    expect(stats).toMatchObject({
      players: 1,
      games: 0,
      robotsPerGame: 0,
      rounds: 0,
      flags: 0,
      robotsDestroyed: 0,
      friendliestBoard: null,
      deadliestBoard: null,
      longestGame: null,
      mostDestroyed: null,
      endings: { flag: 0, lastRobot: 0, nobody: 0 },
      topBoards: [],
      builtAt: NOW,
    });
    expect(stats.weeks).toHaveLength(12);
    expect(stats.weeks.every((week) => week.games === 0)).toBe(true);
  });
});

describe('which games count', () => {
  const numbers = (game) => {
    const { games, rounds, flags, robotsDestroyed, topBoards, longestGame, mostDestroyed } =
      compute({
        games: [game],
        seats: [seat(game._id, 'ann', { lives: 1, visited_checkpoints: 2 })],
        accounts: [account('ann')],
      });
    return { games, rounds, flags, robotsDestroyed, topBoards, longestGame, mostDestroyed };
  };
  const NOTHING = {
    games: 0,
    rounds: 0,
    flags: 0,
    robotsDestroyed: 0,
    topBoards: [],
    longestGame: null,
    mostDestroyed: null,
  };

  it('counts a finished game, one nobody won included', () => {
    expect(numbers(finished('g'))).toMatchObject({
      games: 1,
      rounds: 5,
      flags: 2,
      robotsDestroyed: 2,
    });
  });

  it('counts a game from before the ranked mark', () => {
    expect(numbers(finished('g', { ranked: undefined })).games).toBe(1);
  });

  it('counts a game on a board that is gone', () => {
    expect(numbers(finished('g', { boardName: 'no_such_board' }))).toMatchObject({
      games: 1,
      flags: 2,
      topBoards: [{ boardName: 'no_such_board', games: 1 }],
    });
  });

  it.each([
    ['still being played', { winner: undefined }],
    ['not started', { started: false }],
    ['unranked', { ranked: false }],
    ['on a dev board', { boardName: 'dev_test' }],
  ])('leaves out a game %s, everywhere', (_, extra) => {
    expect(numbers(finished('g', extra))).toEqual(NOTHING);
  });
});

describe('the six numbers', () => {
  it('sums over the counted games and their seats', () => {
    const stats = compute({
      games: [finished('a', { programRound: 4 }), finished('b', { programRound: 7 })],
      seats: [
        seat('a', 'ann', { lives: 0, visited_checkpoints: 1 }),
        seat('a', 'bob', { lives: 2, visited_checkpoints: 3 }),
        seat('b', 'ann'),
      ],
      accounts: [account('ann'), account('bob'), account('never_played')],
    });

    expect(stats).toMatchObject({
      players: 3,
      games: 2,
      robotsPerGame: 1.5,
      rounds: 11,
      flags: 4,
      robotsDestroyed: 4,
    });
  });

  it('rounds robots per game to one decimal, over the games that have a seat', () => {
    const { robotsPerGame, games } = compute({
      games: ['a', 'b', 'c', 'empty'].map((id) => finished(id)),
      seats: [seat('a', 'u1'), seat('a', 'u2'), seat('b', 'u1'), seat('c', 'u1')],
    });

    expect(games).toBe(4);
    expect(robotsPerGame).toBe(1.3);
  });
});

describe('friendliest and deadliest board', () => {
  it('are both null with one board of three games', () => {
    const stats = together(
      onBoard('default', 3, { lives: 0, visited_checkpoints: 3 }),
      onBoard('twister', 2, { lives: 0, visited_checkpoints: 4 })
    );

    expect(stats).toMatchObject({ friendliestBoard: null, deadliestBoard: null });
  });

  it('are both set with two', () => {
    const stats = together(
      onBoard('default', 3, { lives: 3, visited_checkpoints: 3 }),
      onBoard('twister', 3, { lives: 1, visited_checkpoints: 1 })
    );

    expect(stats).toMatchObject({
      friendliestBoard: { boardName: 'default', share: 1 },
      deadliestBoard: { boardName: 'twister', destroyedPerGame: 2 },
    });
  });

  // Flags per robot would pick twister, 3 to 2.
  it('takes the friendliest by the share of its flags touched, not by their number', () => {
    const { friendliestBoard } = together(
      onBoard('twister', 3, { visited_checkpoints: 3 }),
      onBoard('checkmate', 3, { visited_checkpoints: 2 })
    );

    expect(friendliestBoard).toEqual({ boardName: 'checkmate', share: 1 });
  });

  it('leaves out a board with fewer than three games', () => {
    const stats = together(
      onBoard('default', 3, { visited_checkpoints: 1 }),
      onBoard('checkmate', 3),
      onBoard('twister', 2, { lives: 0, visited_checkpoints: 4 })
    );

    expect(stats.friendliestBoard.boardName).toBe('default');
    expect(stats.deadliestBoard.boardName).not.toBe('twister');
  });

  it('gives a tie to the board with more games', () => {
    const stats = together(
      onBoard('checkmate', 3, { lives: 2, visited_checkpoints: 2 }),
      onBoard('default', 4, { lives: 2, visited_checkpoints: 3 })
    );

    expect(stats.friendliestBoard.boardName).toBe('default');
    expect(stats.deadliestBoard.boardName).toBe('default');
  });

  it('never has a gone board as the friendliest', () => {
    const { friendliestBoard } = together(
      onBoard('no_such_board', 3, { visited_checkpoints: 9 }),
      onBoard('default', 3, { visited_checkpoints: 1 })
    );

    expect(friendliestBoard.boardName).toBe('default');
  });

  it('counts the deaths per game, not per robot', () => {
    const crowded = onBoard('default', 3, { lives: 2 });
    crowded.seats.push(...crowded.games.map((game) => seat(game._id, 'bob', { lives: 1 })));

    const { deadliestBoard } = together(crowded, onBoard('twister', 3, { lives: 1 }));

    expect(deadliestBoard).toEqual({ boardName: 'default', destroyedPerGame: 3 });
  });

  it('skips a board whose every seat is gone for the friendliest', () => {
    const { games } = onBoard('twister', 3);

    const { friendliestBoard } = together({ games, seats: [] }, onBoard('default', 3));

    expect(friendliestBoard).toEqual({ boardName: 'default', share: 0 });
  });
});

describe('longest game', () => {
  it('is the most rounds, and the latest on a tie', () => {
    const { longestGame } = compute({
      games: [
        finished('old', { programRound: 9, stopped: NOW - 2 * DAY }),
        finished('new', { programRound: 9, stopped: NOW - DAY, boardName: 'twister' }),
        finished('untimed', { programRound: 9, stopped: undefined, boardName: 'checkmate' }),
        finished('short', { programRound: 8 }),
      ],
    });

    expect(longestGame).toEqual({ boardName: 'twister', rounds: 9 });
  });
});

describe('most destroyed player', () => {
  const games = [finished('a'), finished('b')];

  it('adds up one account over its games, under the name it has now', () => {
    const { mostDestroyed } = compute({
      games,
      seats: [
        seat('a', 'u1', { lives: 1 }),
        seat('b', 'u1', { lives: 1 }),
        seat('a', 'u2', { lives: 0 }),
      ],
      accounts: [account('u1', 'ann'), account('u2', 'bob')],
    });

    expect(mostDestroyed).toEqual({ userId: 'u1', name: 'ann', destroyed: 4 });
  });

  it('leaves out a deleted account', () => {
    const { mostDestroyed, robotsDestroyed } = compute({
      games,
      seats: [seat('a', 'gone', { lives: 0 }), seat('a', 'u2', { lives: 2 })],
      accounts: [account('u2', 'bob')],
    });

    expect(mostDestroyed).toEqual({ userId: 'u2', name: 'bob', destroyed: 1 });
    expect(robotsDestroyed).toBe(4);
  });

  it('is null when no robot was destroyed', () => {
    const { mostDestroyed } = compute({
      games,
      seats: [seat('a', 'u1')],
      accounts: [account('u1')],
    });

    expect(mostDestroyed).toBeNull();
  });
});

describe('games per week', () => {
  const weeksOf = (...times) =>
    compute({ games: times.map((stopped, i) => finished(`g${i}`, { stopped })) }).weeks;

  it('has twelve weeks from Monday 00:00 UTC, oldest first, the last one this week', () => {
    expect(weeksOf().map((week) => week.start)).toEqual(
      Array.from({ length: 12 }, (_, i) => MONDAY - (11 - i) * WEEK)
    );
  });

  it('starts a week on its Monday and ends the one before a millisecond earlier', () => {
    const weeks = weeksOf(MONDAY, MONDAY - 1);

    expect(weeks[11].games).toBe(1);
    expect(weeks[10].games).toBe(1);
  });

  it('leaves out a game older than the twelve weeks, or with no time', () => {
    const first = MONDAY - 11 * WEEK;
    const weeks = weeksOf(first, first - 1, undefined);

    expect(weeks[0].games).toBe(1);
    expect(weeks.reduce((total, week) => total + week.games, 0)).toBe(1);
  });

  it.each([
    ['its Monday at midnight', MONDAY],
    ['its Sunday at the last millisecond', MONDAY + WEEK - 1],
  ])('puts this week last on %s', (_, now) => {
    expect(computeStats([], [], [], now).weeks[11].start).toBe(MONDAY);
  });
});

describe('how games end', () => {
  const endingsOf = (game, seats = []) => compute({ games: [game], seats }).endings;

  it('is the last flag when the winner touched them all', () => {
    const seats = [seat('g', 'ann', { visited_checkpoints: 3 }), seat('g', 'bob')];

    expect(endingsOf(finished('g', wonBy('ann')), seats)).toEqual({
      flag: 1,
      lastRobot: 0,
      nobody: 0,
    });
  });

  it('is the last robot left when the winner touched fewer', () => {
    const seats = [seat('g', 'ann', { visited_checkpoints: 2 }), seat('g', 'bob', { lives: 0 })];

    expect(endingsOf(finished('g', wonBy('ann')), seats)).toEqual({
      flag: 0,
      lastRobot: 1,
      nobody: 0,
    });
  });

  it('is nobody for a game with no winner', () => {
    expect(endingsOf(finished('g'))).toEqual({ flag: 0, lastRobot: 0, nobody: 1 });
  });

  it.each([
    ['whose winner has no row', finished('g', wonBy('ann'))],
    ['on a board that is gone', finished('g', { ...wonBy('bob'), boardName: 'no_such_board' })],
    ['nobody won on a board that is gone', finished('g', { boardName: 'no_such_board' })],
    ['whose winner was never matched to an account', finished('g', { winner: 'departed' })],
  ])('leaves out a game %s', (_, game) => {
    expect(endingsOf(game, [seat('g', 'bob')])).toEqual({ flag: 0, lastRobot: 0, nobody: 0 });
  });
});

describe('favorite boards', () => {
  it('is the three with the most games, a tie by name', () => {
    const { topBoards } = together(
      onBoard('twister', 1),
      onBoard('checkmate', 2),
      onBoard('default', 3),
      onBoard('island_hop', 1)
    );

    expect(topBoards).toEqual([
      { boardName: 'default', games: 3 },
      { boardName: 'checkmate', games: 2 },
      { boardName: 'island_hop', games: 1 },
    ]);
  });
});

describe('the build', () => {
  beforeEach(() => {
    resetFakeCollections();
    vi.restoreAllMocks();
  });

  const finishedGame = () => insertGame({ winner: 'Nobody', stopped: Date.now() });

  it('writes the one document from the collections', async () => {
    await Meteor.users.insertAsync({ _id: 'u1', profile: { name: 'ann' } });
    const game = await finishedGame();
    await insertPlayer(game._id, { userId: 'u1', lives: 1, visited_checkpoints: 2 });

    await buildStats();

    expect(await Stats.find().fetchAsync()).toEqual([
      expect.objectContaining({
        _id: 'site',
        players: 1,
        games: 1,
        flags: 2,
        mostDestroyed: { userId: 'u1', name: 'ann', destroyed: 2 },
      }),
    ]);
  });

  it('updates it in place the second time, with no old record left', async () => {
    const remove = vi.spyOn(Stats, 'removeAsync');
    const game = await finishedGame();
    await buildStats();
    expect((await Stats.findOneAsync('site')).longestGame).not.toBeNull();

    await Games.removeAsync(game._id);
    await buildStats();

    expect(await Stats.find().countAsync()).toBe(1);
    expect(await Stats.findOneAsync('site')).toMatchObject({ games: 0, longestGame: null });
    expect(remove).not.toHaveBeenCalled();
  });

  it('never reads the segment snapshot', async () => {
    const find = vi.spyOn(Games, 'find');

    await buildStats();

    const [, options] = find.mock.calls[0];
    expect(Object.values(options.fields).every((value) => value === 1)).toBe(true);
    expect(options.fields).not.toHaveProperty('segmentSnapshot');
  });

  it('runs from its hourly job', async () => {
    await finishedGame();

    await runCronJob('Build site stats');

    expect((await Stats.findOneAsync('site')).games).toBe(1);
  });

  it('runs at boot, and a failure there is logged and does not stop the boot', async () => {
    await finishedGame();
    await runStartup();
    expect((await Stats.findOneAsync('site')).games).toBe(1);

    const failure = new Error('no stats today');
    vi.spyOn(Stats, 'updateAsync').mockRejectedValue(failure);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(runStartup()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith('Could not build the site stats', failure);
  });
});

// The fixtures above lean on these numbers.
it('uses boards with the flag counts the tests say', () => {
  const flags = (name) => BoardBox.getBoard(name).checkpoints.length;
  expect([flags('default'), flags('twister'), flags('checkmate')]).toEqual([3, 4, 2]);
});
