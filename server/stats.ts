import { BoardBox } from '../both/board_box.ts';
import { getUsername } from '../both/permissions.ts';
import { Games, type GameDoc } from '../collections/games.ts';
import { Players, type PlayerDoc } from '../collections/players.ts';
import { Stats, STATS_ID, type StatsDoc, type TitleCounter } from '../collections/stats.ts';

// A board with fewer counted games than this is no record holder.
const MIN_BOARD_GAMES = 3;
// A win rate or an average over fewer games than this says little.
const MIN_PLAYER_GAMES = 5;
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
type StatsSeat = Pick<PlayerDoc, 'gameId' | 'userId' | 'lives' | 'visited_checkpoints' | 'tally'>;
type StatsAccount = Pick<Meteor.User, '_id' | 'profile' | 'emails'>;

interface BoardTally {
  boardName: string;
  games: number;
  seats: number;
  flags: number;
  destroyed: number;
}

interface PlayerTally {
  userId: string;
  name: string;
  games: number;
  wins: number;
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
    { fields: { gameId: 1, userId: 1, lives: 1, visited_checkpoints: 1, tally: 1 } }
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
  const title = (counter: TitleCounter) => titleOf(counter, countedSeats, accounts);

  return {
    players: accounts.length,
    games: counted.length,
    robotsPerGame: seatedGames ? Math.round((countedSeats.length / seatedGames) * 10) / 10 : 0,
    rounds: sum(counted.map((game) => game.programRound)),
    flags: sum(countedSeats.map((seat) => seat.visited_checkpoints)),
    robotsDestroyed: sum(countedSeats.map(destroyedCount)),
    ...boardRecords(boards),
    longestGame: longestGame(counted),
    shortestWin: shortestWin(counted, seatsByGame),
    ...playerRecords(tallyPlayers(counted, seatsByGame, accounts)),
    titles: {
      pushes: title('pushes'),
      timesPushed: title('timesPushed'),
      hitsGiven: title('hitsGiven'),
      hitsTaken: title('hitsTaken'),
      pits: title('pits'),
      boardDamage: title('boardDamage'),
      roundsDown: title('roundsDown'),
      optionCards: title('optionCards'),
      beltTiles: title('beltTiles'),
      gearTurns: title('gearTurns'),
      pusherMoves: title('pusherMoves'),
    },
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

function shortestWin(
  games: StatsGame[],
  seatsByGame: Map<string, StatsSeat[]>
): StatsDoc['shortestWin'] {
  const byFlag = games
    .filter((game) => endingOf(game, seatsByGame) === 'flag')
    .sort((a, b) => (b.stopped ?? 0) - (a.stopped ?? 0));
  const shortest = highest(byFlag, (game) => -game.programRound);
  return shortest && { boardName: shortest.boardName, rounds: shortest.programRound };
}

// Accounts that still exist, by name, so a tie never trades places between rebuilds.
function tallyPlayers(
  games: StatsGame[],
  seatsByGame: Map<string, StatsSeat[]>,
  accounts: StatsAccount[]
): PlayerTally[] {
  const players = new Map<string, PlayerTally>(
    accounts.map((account) => [
      account._id,
      {
        userId: account._id,
        name: getUsername(account),
        games: 0,
        wins: 0,
        flags: 0,
        destroyed: 0,
      },
    ])
  );
  for (const { _id, winnerUserId } of games) {
    for (const seat of seatsByGame.get(_id) ?? []) {
      const player = players.get(seat.userId);
      if (!player) continue;
      player.games++;
      // Per seat, so a winner whose seat is gone never has more wins than games.
      if (seat.userId === winnerUserId) player.wins++;
      player.flags += seat.visited_checkpoints;
      player.destroyed += destroyedCount(seat);
    }
  }
  return [...players.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function playerRecords(
  players: PlayerTally[]
): Pick<StatsDoc, 'bestWinRate' | 'mostFlags' | 'mostDestroyed'> {
  // More games first, so the same rate over more of them wins.
  const regulars = players
    .filter((player) => player.games >= MIN_PLAYER_GAMES && player.wins > 0)
    .sort((a, b) => b.games - a.games);
  const winner = highest(regulars, (player) => player.wins / player.games);
  const flags = highest(
    players.filter((player) => player.flags > 0),
    (player) => player.flags
  );
  const destroyed = highest(
    players.filter((player) => player.destroyed > 0),
    (player) => player.destroyed
  );
  return {
    bestWinRate: winner && {
      userId: winner.userId,
      name: winner.name,
      wins: winner.wins,
      games: winner.games,
    },
    mostFlags: flags && { userId: flags.userId, name: flags.name, flags: flags.flags },
    mostDestroyed: destroyed && {
      userId: destroyed.userId,
      name: destroyed.name,
      destroyed: destroyed.destroyed,
    },
  };
}

// The leader by sum, and by average over the games that kept this counter: one that did not is no
// zero. Accounts that still exist, by name, so a tie never trades places between rebuilds.
function titleOf(
  counter: TitleCounter,
  seats: StatsSeat[],
  accounts: StatsAccount[]
): StatsDoc['titles'][TitleCounter] {
  const byAccount = new Map<string, number[]>(accounts.map(({ _id }) => [_id, []]));
  for (const { userId, tally } of seats) {
    const count = tally?.[counter];
    if (count != null) byAccount.get(userId)?.push(count);
  }
  const players = accounts
    .map((account) => {
      const counts = byAccount.get(account._id) ?? [];
      return {
        userId: account._id,
        name: getUsername(account),
        games: counts.length,
        total: sum(counts),
      };
    })
    .filter((player) => player.total > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  const average = (player: (typeof players)[number]) => player.total / player.games;
  const most = highest(players, (player) => player.total);
  const mostPerGame = highest(
    players.filter((player) => player.games >= MIN_PLAYER_GAMES),
    average
  );
  return {
    total: most && { userId: most.userId, name: most.name, value: most.total },
    perGame: mostPerGame && {
      userId: mostPerGame.userId,
      name: mostPerGame.name,
      value: average(mostPerGame),
    },
  };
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

function countEndings(
  games: StatsGame[],
  seatsByGame: Map<string, StatsSeat[]>
): StatsDoc['endings'] {
  const endings = { flag: 0, lastRobot: 0, nobody: 0 };
  for (const game of games) {
    const ending = endingOf(game, seatsByGame);
    if (ending) endings[ending]++;
  }
  return endings;
}

// The game keeps no reason for its end, but the winner's row gives it. A game that cannot
// say, with its board or its winner's row gone, is in none of the three.
function endingOf(
  { _id, boardName, winner, winnerUserId }: StatsGame,
  seatsByGame: Map<string, StatsSeat[]>
): keyof StatsDoc['endings'] | undefined {
  const flags = flagCount(boardName);
  if (flags === undefined) return undefined;
  // An old win whose account was never found has a name here, and somebody did win it.
  if (winnerUserId === undefined) return winner === 'Nobody' ? 'nobody' : undefined;
  const row = seatsByGame.get(_id)?.find((seat) => seat.userId === winnerUserId);
  if (!row) return undefined;
  // The test `checkIfWeHaveAWinner` in both/gamestate.ts makes first.
  return row.visited_checkpoints === flags ? 'flag' : 'lastRobot';
}
