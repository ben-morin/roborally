import { BoardBox } from '../both/board_box.ts';
import { getUsername } from '../both/permissions.ts';
import { Games, type GameDoc } from '../collections/games.ts';
import { Players, type PlayerDoc } from '../collections/players.ts';
import { Stats, STATS_ID, type StatsDoc } from '../collections/stats.ts';

// A board with fewer counted games than this is no record holder.
const MIN_BOARD_GAMES = 3;
const TOP_BOARDS = 3;
const WEEKS = 12;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
// The first Monday of the epoch, which began on a Thursday.
const FIRST_MONDAY = 4 * DAY_MS;
// What a seat starts with on every board but the dev ones, which are not counted.
const START_LIVES = 3;

type StatsGame = Pick<
  GameDoc,
  | '_id'
  | 'boardName'
  | 'programRound'
  | 'ranked'
  | 'started'
  | 'stopped'
  | 'winner'
  | 'winnerUserId'
>;
type StatsSeat = Pick<PlayerDoc, 'gameId' | 'userId' | 'lives' | 'visited_checkpoints'>;
type StatsAccount = Pick<Meteor.User, '_id' | 'profile' | 'emails'>;

interface BoardTally {
  boardName: string;
  games: number;
  seats: number;
  flags: number;
  destroyed: number;
}

export async function buildStats() {
  console.log('Building site stats');

  // Projected, because a whole game brings its `segmentSnapshot`, several kilobytes each.
  const games = await Games.find(
    {},
    {
      fields: {
        boardName: 1,
        programRound: 1,
        ranked: 1,
        started: 1,
        stopped: 1,
        winner: 1,
        winnerUserId: 1,
      },
    }
  ).fetchAsync();
  const seats = await Players.find(
    {},
    { fields: { gameId: 1, userId: 1, lives: 1, visited_checkpoints: 1 } }
  ).fetchAsync();
  const accounts = await Meteor.users
    .find({}, { fields: { 'profile.name': 1, emails: 1 } })
    .fetchAsync();

  const stats = computeStats(games, seats, accounts, Date.now());
  // In place: a remove and an insert would take the card off an open page for a moment.
  const updated = await Stats.updateAsync(STATS_ID, { $set: stats });
  if (!updated) await Stats.insertAsync({ _id: STATS_ID, ...stats });
}

/** Every counting rule, with no database. `now` is in epoch milliseconds. */
export function computeStats(
  games: StatsGame[],
  seats: StatsSeat[],
  accounts: StatsAccount[],
  now: number
): Omit<StatsDoc, '_id'> {
  const counted = games.filter(isCounted);
  const seatsByGame = new Map<string, StatsSeat[]>(counted.map((game) => [game._id, []]));
  for (const seat of seats) seatsByGame.get(seat.gameId)?.push(seat);
  const countedSeats = [...seatsByGame.values()].flat();
  const seatedGames = [...seatsByGame.values()].filter((inGame) => inGame.length > 0).length;
  const boards = tallyBoards(counted, seatsByGame);

  return {
    players: accounts.length,
    games: counted.length,
    robotsPerGame: seatedGames ? Math.round((countedSeats.length / seatedGames) * 10) / 10 : 0,
    rounds: sum(counted.map((game) => game.programRound)),
    flags: sum(countedSeats.map((seat) => seat.visited_checkpoints)),
    robotsDestroyed: sum(countedSeats.map(destroyedCount)),
    ...boardRecords(boards),
    longestGame: longestGame(counted),
    mostDestroyed: mostDestroyed(countedSeats, accounts),
    weeks: gamesPerWeek(counted, now),
    endings: countEndings(counted, seatsByGame),
    topBoards: boards.slice(0, TOP_BOARDS).map(({ boardName, games }) => ({ boardName, games })),
    builtAt: now,
  };
}

// Only `ranked: false` leaves a game out: one from before the field counts, as in the rankings.
function isCounted(game: StatsGame) {
  return (
    game.started &&
    game.winner !== undefined &&
    game.ranked !== false &&
    !BoardBox.groupOf(game.boardName)?.devOnly
  );
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function destroyedCount(seat: StatsSeat) {
  return START_LIVES - seat.lives;
}

// Undefined for a board that is gone.
function flagCount(boardName: string) {
  return BoardBox.hasBoard(boardName) ? BoardBox.getBoard(boardName).checkpoints.length : undefined;
}

// Most games first, then by name, so a tie never trades places between rebuilds.
function tallyBoards(games: StatsGame[], seatsByGame: Map<string, StatsSeat[]>): BoardTally[] {
  const boards = new Map<string, BoardTally>();
  for (const { _id, boardName } of games) {
    const board = boards.get(boardName) ?? {
      boardName,
      games: 0,
      seats: 0,
      flags: 0,
      destroyed: 0,
    };
    const inGame = seatsByGame.get(_id) ?? [];
    board.games++;
    board.seats += inGame.length;
    board.flags += sum(inGame.map((seat) => seat.visited_checkpoints));
    board.destroyed += sum(inGame.map(destroyedCount));
    boards.set(boardName, board);
  }
  return [...boards.values()].sort(
    (a, b) => b.games - a.games || a.boardName.localeCompare(b.boardName)
  );
}

// Both null until two boards qualify: one alone would be the friendliest and the deadliest.
function boardRecords(boards: BoardTally[]): Pick<StatsDoc, 'friendliestBoard' | 'deadliestBoard'> {
  const qualified = boards.filter((board) => board.games >= MIN_BOARD_GAMES);
  if (qualified.length < 2) return { friendliestBoard: null, deadliestBoard: null };

  // A share, not flags per robot: boards have 2, 3 or 4 flags.
  const shares = qualified.flatMap(({ boardName, seats, flags }) => {
    const possible = seats * (flagCount(boardName) ?? 0);
    return possible > 0 ? [{ boardName, share: flags / possible }] : [];
  });
  const deaths = qualified.map(({ boardName, games, destroyed }) => ({
    boardName,
    destroyedPerGame: destroyed / games,
  }));
  return {
    friendliestBoard: highest(shares, (board) => board.share),
    deadliestBoard: highest(deaths, (board) => board.destroyedPerGame),
  };
}

// The first of the highest, so the order of `items` settles a tie.
function highest<T>(items: T[], value: (item: T) => number): T | null {
  return items.reduce<T | null>(
    (best, item) => (best === null || value(item) > value(best) ? item : best),
    null
  );
}

function longestGame(games: StatsGame[]): StatsDoc['longestGame'] {
  const latestFirst = [...games].sort((a, b) => (b.stopped ?? 0) - (a.stopped ?? 0));
  const longest = highest(latestFirst, (game) => game.programRound);
  return longest && { boardName: longest.boardName, rounds: longest.programRound };
}

function mostDestroyed(seats: StatsSeat[], accounts: StatsAccount[]): StatsDoc['mostDestroyed'] {
  const byAccount = new Map<string, number>();
  for (const seat of seats) {
    byAccount.set(seat.userId, (byAccount.get(seat.userId) ?? 0) + destroyedCount(seat));
  }
  const players = accounts
    .map((account) => ({
      userId: account._id,
      name: getUsername(account),
      destroyed: byAccount.get(account._id) ?? 0,
    }))
    .filter((player) => player.destroyed > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return highest(players, (player) => player.destroyed);
}

function gamesPerWeek(games: StatsGame[], now: number): StatsDoc['weeks'] {
  const thisWeek = weekStart(now);
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({
    start: thisWeek - (WEEKS - 1 - i) * WEEK_MS,
    games: 0,
  }));
  for (const { stopped } of games) {
    if (stopped === undefined) continue;
    const week = weeks.find(({ start }) => start === weekStart(stopped));
    if (week) week.games++;
  }
  return weeks;
}

// Monday 00:00 UTC of the week `time` is in. UTC has no clock change, so a week is one length.
function weekStart(time: number) {
  return FIRST_MONDAY + Math.floor((time - FIRST_MONDAY) / WEEK_MS) * WEEK_MS;
}

// The game keeps no reason for its end, but the winner's row gives it. A game that cannot
// say, with its board or its winner's row gone, is in none of the three.
function countEndings(
  games: StatsGame[],
  seatsByGame: Map<string, StatsSeat[]>
): StatsDoc['endings'] {
  const endings = { flag: 0, lastRobot: 0, nobody: 0 };
  for (const { _id, boardName, winner, winnerUserId } of games) {
    const flags = flagCount(boardName);
    if (flags === undefined) continue;
    if (winnerUserId === undefined) {
      // An old win whose account was never found has a name here, and somebody did win it.
      if (winner === 'Nobody') endings.nobody++;
      continue;
    }
    const row = seatsByGame.get(_id)?.find((seat) => seat.userId === winnerUserId);
    if (!row) continue;
    // The test `checkIfWeHaveAWinner` in both/gamestate.ts makes first.
    if (row.visited_checkpoints === flags) endings.flag++;
    else endings.lastRobot++;
  }
  return endings;
}
