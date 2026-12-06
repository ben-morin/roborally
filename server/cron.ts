// The five scheduled jobs. Each is registered at module load and none runs until
// `startCron()` is called from `Meteor.startup` in server/main.ts, after the backfills and the
// boot-time stalled-turn sweep. Nothing else in the app touches quave:synced-cron.
import { SyncedCron } from 'meteor/quave:synced-cron';
import { autoSubmitIfTimedOut, forceSubmitStragglersAsync } from '../both/cardlogic.ts';
import { clockSeconds, ROUND_SECONDS } from '../both/clock.ts';
import { GameLogic } from '../both/gamelogic.ts';
import { GameState } from '../both/gamestate.ts';
import { Games, type Game } from '../collections/games.ts';
import { Players, type Player } from '../collections/players.ts';
import { bootedAtMs } from './boot.ts';
import { buildHighscores } from './highscores.ts';
import { resumeStalledTurnsAsync } from './resume.ts';

export function startCron() {
  SyncedCron.start();
}

// mizzao:user-status marks every user offline in its own startup hook, and clients take
// a few seconds to reconnect — after a long outage, up to five minutes of DDP back-off.
// Until they do, every live game looks abandoned; `Clean up abandoned games` sits out this
// grace from `bootedAtMs()` so a restart cannot end a game as "Nobody" or hand it to the
// first player back.
//
// `Meteor.settings.BOOT_GRACE_SEC` overrides the five minutes — in seconds, because the
// value is written by hand and nobody should have to count zeroes to set ten seconds. It is
// there for test runs, which have neither the reconnect back-off the default is measured
// against nor the patience to sit out five minutes to watch this job do anything;
// test/e2e/settings.json sets it. Leave it unset in production.
const DEFAULT_BOOT_GRACE_SEC = 5 * 60;

// Read per tick rather than once at load, so a nonsense value cannot be baked in for the
// life of the process and a test can change it between cases.
function bootGraceMs() {
  const configured = Meteor.settings?.BOOT_GRACE_SEC;
  const seconds =
    typeof configured === 'number' && configured >= 0 ? configured : DEFAULT_BOOT_GRACE_SEC;
  return seconds * 1000;
}

SyncedCron.config({ log: false });

SyncedCron.add({
  name: 'Build highscore lists',
  schedule: (parser) => parser.text('every 1 hour'),
  job: async () => {
    console.log('CRON: Building highscore lists');
    await buildHighscores();
  },
});

SyncedCron.add({
  name: 'Clean up unstarted games',
  schedule: (parser) => parser.text('every 5 minutes'),
  job: async () => {
    const openGames = await Games.find({ started: false }).fetchAsync();
    for (const game of openGames) {
      const owner = await Meteor.users.findOneAsync(game.userId);
      // mizzao:user-status writes `status` on login and its startup reset only touches
      // users who were already online, so an account that has never logged in has no
      // such field — and reading through it here would throw, as it does today. Creating
      // a game requires a login, so the owner of one has been through that hook.
      if (owner && !owner.status!.online) {
        await delay(5000);
        const ownerRecheck = await Meteor.users.findOneAsync(game.userId);
        if (ownerRecheck && !ownerRecheck.status!.online) {
          console.log(`Removing unstarted game: ${game._id}`);
          // Rows and all, the same way `cancelGame` does it — a bare `Games.removeAsync`
          // here left the players, cards, deck and chat behind as orphans.
          await game.removeWithChildrenAsync();
        }
      }
    }
  },
});

SyncedCron.add({
  name: 'Recover stalled programming timers',
  schedule: (parser) => parser.text('every 1 minute'),
  job: async () => {
    // The programming timer is a `Meteor.setTimeout`, so it lives in this process and
    // does not survive a restart. A deploy landing mid-turn therefore leaves the game on
    // `timer: 1` forever — and nothing else recovers it: the client only auto-submits
    // when it sees `timer: 0`, so with the timer stuck at 1 both ends wait for each
    // other. This is the routine cause of a game hanging in the program phase.
    //
    // Only the programming timer is handled here. A game stalled inside the turn itself
    // is `Recover stalled turns`' business, below.
    //
    // A clock is lost once its own length and 30 s more have passed. The selectors use the
    // shortest clock's cutoff, and each game's own length decides: ending a 90-second clock
    // at 60 s would cut the round short, and its grace branch would overlap a live grace.
    const now = Date.now();
    const shortest = Math.min(GameLogic.TIMER, ...ROUND_SECONDS);
    const cutoff = new Date(now - (shortest + 30) * 1000);
    const lost = (game: Game, since: Date) =>
      since.getTime() < now - (clockSeconds(game) + 30) * 1000;
    const stalled = await Games.find({
      started: true,
      gamePhase: GameState.PHASE.PROGRAM,
      timer: 1,
      timerStartedAt: { $lt: cutoff },
    }).fetchAsync();

    for (const game of stalled) {
      // `timerStartedAt` is `Date | null`; the selector above matches it with `$lt`, which
      // no null ever satisfies.
      const timerStartedAt = game.timerStartedAt!;
      if (!lost(game, timerStartedAt)) continue;
      console.log(`Recovering stalled programming timer for game ${game._id}`);
      // Hand back to the very code the lost timeout would have run. Its own guard
      // re-reads the game and checks it is still acting on this timer instance, so a
      // race with a player submitting in the meantime resolves harmlessly.
      await autoSubmitIfTimedOut(game._id, timerStartedAt);
    }

    // The other place the timer can die: inside the 2.5 s grace after it fired, with
    // `timer: 0` and `timerStartedAt` already cleared. An open tab re-sends its submit on
    // reconnect; a closed one leaves the game there forever. `lastStepAt` is the arming
    // claim's stamp, so the same per-game deadline means the grace ended at least 27 s ago
    // and the force-submit cannot overlap a live one.
    const inGrace = await Games.find({
      started: true,
      gamePhase: GameState.PHASE.PROGRAM,
      timer: 0,
      lastStepAt: { $lt: cutoff },
    }).fetchAsync();

    for (const game of inGrace) {
      // Matched with `$lt` above, which no null satisfies.
      if (!lost(game, game.lastStepAt!)) continue;
      console.log(`Recovering programming timer lost in its grace for game ${game._id}`);
      // The round this fetch saw: each force awaits a whole turn, so a later game in the
      // list can be a round further on by the time it is reached.
      await forceSubmitStragglersAsync(game._id, game.programRound);
    }
  },
});

SyncedCron.add({
  name: 'Recover stalled turns',
  schedule: (parser) => parser.text('every 1 minute'),
  // Fire-and-forget by design — see server/resume.ts. Awaiting the replays would hold
  // this job for the rest of the turn and push back its next tick.
  job: () => resumeStalledTurnsAsync(),
});

SyncedCron.add({
  name: 'Clean up abandoned games',
  schedule: (parser) => parser.text('every 1 minute'),
  job: async () => {
    const graceMs = bootGraceMs();
    if (Date.now() - bootedAtMs() < graceMs) {
      console.log(
        `Skipping abandoned-game check: the server booted less than ${Math.round(graceMs / 1000)}s ago`
      );
      return;
    }
    const liveGames = await Games.find({ started: true, winner: { $exists: false } }).fetchAsync();
    for (const game of liveGames) {
      const players = await Players.find({ gameId: game._id }).fetchAsync();
      const numPlayers = players.length;
      let playersOnline = 0;
      let lastManStanding: Player | null = null;

      await Promise.all(
        players.map(async (player) => {
          const user = await Meteor.users.findOneAsync(player.userId);
          // `status!` for the same reason as the unstarted-game job above: holding a
          // Players row means this account has logged in at least once.
          if (user && !user.status!.online) {
            await delay(5000);
            const userRecheck = await Meteor.users.findOneAsync(player.userId);
            if (userRecheck && !userRecheck.status!.online) {
              await player.chatAsync(`disconnected and left the game`);
            } else {
              lastManStanding = player;
              playersOnline++;
            }
          } else {
            lastManStanding = player;
            playersOnline++;
          }
        })
      );

      console.log(`Game ${game._id}: ${playersOnline} of ${numPlayers} players online.`);

      if (playersOnline === 0) {
        await endGame(game._id, null);
      } else if (playersOnline === 1 && numPlayers > 1) {
        // By seats, not by the board's minimum: every board starts with one player, and a
        // solo game has nobody to lose to.
        // Only rebuild when the game really ended: a lost claim wrote no winner.
        if (await endGame(game._id, lastManStanding)) await buildHighscores();
      }
    }

    // clean up inactive users
    const inactiveThreshold = new Date();
    inactiveThreshold.setMinutes(inactiveThreshold.getMinutes() - 30);
    await Meteor.users.updateAsync(
      { 'status.lastActivity': { $lt: inactiveThreshold } },
      { $set: { 'status.online': false } },
      { multi: true }
    );
  },
});

async function delay(ms: number) {
  return new Promise((resolve) => Meteor.setTimeout(resolve, ms));
}

// `player` is the last one standing, or null when nobody was left.
//
// `endAsync` takes the claim, and this job is where that was learned: the stalled-turn
// sweep will happily replay a segment for a game nobody is online for, and a PLAY replay
// runs ~30 s while this job ticks every minute — so a driver is often still inside the
// turn when this runs. As a plain update
// this left `step` alone, the driver's next claim still matched, and it wrote the game back
// to a live phase: ENDED and live at once, and never looked at again, because the query
// above filters on a missing `winner`.
//
// The game is re-read rather than passed in, because the caller's copy predates the
// five-second offline recheck and a stale `step` would lose a claim that should win.
// Returns whether the game was actually ended.
async function endGame(gameId: string, player: Player | null) {
  const game = await Games.findOneAsync(gameId);
  if (!game) return false;

  const ended = await game.endAsync(player);

  if (ended) {
    console.log(`Ending abandoned game: ${gameId}`);
  } else {
    // Something moved the game between the read and the write. Leave it — this job runs
    // every minute and an abandoned game is still abandoned on the next tick.
    console.log(`Game ${gameId} moved while being ended; leaving it for the next tick`);
  }
  return ended;
}
