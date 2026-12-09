// The five scheduled jobs. Each is registered at module load and none runs until
// `startCron()` is called from `Meteor.startup` in server/main.ts, after the backfills and the
// boot-time stalled-turn sweep. Nothing else in the app touches quave:synced-cron.
import { SyncedCron } from 'meteor/quave:synced-cron';
import { autoSubmitIfTimedOut, forceSubmitStragglersAsync } from '../both/cardlogic.ts';
import { clockSeconds, ROUND_SECONDS } from '../both/clock.ts';
import { GameLogic } from '../both/gamelogic.ts';
import { GameState } from '../both/gamestate.ts';
import { removePlayerAsync } from '../both/methods/games.ts';
import { getUsername } from '../both/permissions.ts';
import { Games, MAX_RESUME_ATTEMPTS, type Game } from '../collections/games.ts';
import { Players } from '../collections/players.ts';
import { bootedAtMs } from './boot.ts';
import { buildHighscores } from './highscores.ts';
import { resumeStalledTurnsAsync, STALL_MS } from './resume.ts';

export function startCron() {
  SyncedCron.start();
}

// mizzao:user-status marks every user offline in its own startup hook, and clients take
// a few seconds to reconnect — after a long outage, up to five minutes of DDP back-off.
// Until they do, every live game looks abandoned; `Clean up abandoned games` sits out this
// grace from `bootedAtMs()` so a restart cannot take every player out of every game.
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

// How long a player may stay offline before `Clean up abandoned games` takes the seat. A
// browser crash or a computer restart comes back inside it, and the game never waits for the
// robot meanwhile: a clock fills in random cards for a player who owes them.
const OFFLINE_GRACE_MS = 5 * 60 * 1000;

// The time each account was first seen offline at a tick, by user id. In memory: a restart
// forgets it, and the boot grace above covers that, as everybody reads as offline then.
const offlineSince = new Map<string, number>();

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
    // A player gone is a player who left: the same removal, in the same phase, where no
    // segment is live under it. A game in any other phase waits for the next tick. Known
    // limit: offline for the whole grace is gone for good, however many seats.
    const now = Date.now();
    const seenOffline = new Set<string>();
    // Presence is read in every live game, whatever its phase, so the time offline runs on
    // while a turn plays; only the removal waits for a removable game.
    const liveGames = await Games.find({ started: true, winner: { $exists: false } }).fetchAsync();
    for (const game of liveGames) {
      const players = await Players.find({ gameId: game._id }).fetchAsync();
      const gone: (Meteor.User | null)[] = [];
      let offline = 0;
      for (const player of players) {
        const account = await offlineAccountAsync(player.userId);
        let past = false;
        if (account) {
          offline++;
          seenOffline.add(player.userId);
          const since = offlineSince.get(player.userId) ?? now;
          offlineSince.set(player.userId, since);
          past = now - since >= OFFLINE_GRACE_MS;
        }
        gone.push(past ? account : null);
      }
      console.log(
        `Game ${game._id}: ${players.length - offline} of ${players.length} players online.`
      );
      if (!removable(game, now)) continue;
      // Outside the program phase only a parked game gets here, and it goes whole: its
      // players cannot leave it, and one not gone yet can wait for an admin's end.
      const whole = game.gamePhase !== GameState.PHASE.PROGRAM;
      if (whole && gone.includes(null)) continue;

      // One at a time, since each removal reads the deck, the seats and the game the one
      // before it wrote.
      for (const [i, account] of gone.entries()) {
        if (!account) continue;
        // The removal before can have driven the turn on, or ended and removed the game.
        const live = await Games.findOneAsync(game._id);
        if (!live || !removable(live, now)) break;
        // Gone already if they left on their own since the read above.
        const player = await Players.findOneAsync(players[i]._id);
        if (!player) continue;
        // A robot out of lives has played its game to the end: its seat stays, and with it
        // the game played, unless the whole game goes.
        if (player.lives <= 0 && !whole) continue;
        try {
          await removePlayerAsync(
            live,
            player,
            `${getUsername(account)} disconnected and left the game`
          );
        } catch (err) {
          // Most likely a game that kept moving while it was being ended. The others go on.
          console.error(`Could not remove a player from game ${game._id}`, err);
          break;
        }
      }
    }
    // Back online, or in no live game any more: the next time offline counts from zero.
    for (const userId of offlineSince.keys()) {
      if (!seenOffline.has(userId)) offlineSince.delete(userId);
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

// The program phase, or a parked game in any phase. The sweep and the board nudge both skip
// a game at the replay cap, but a player's answer or a clock can still drive it, so it must
// also have gone a whole stall with no step.
function removable(game: Game, now: number) {
  if (game.gamePhase === GameState.PHASE.PROGRAM) return true;
  const parked = (game.resumeAttempts ?? 0) >= MAX_RESUME_ATTEMPTS;
  return parked && (game.lastStepAt?.getTime() ?? 0) < now - STALL_MS;
}

async function delay(ms: number) {
  return new Promise((resolve) => Meteor.setTimeout(resolve, ms));
}

// The account of a player who is offline; null for one online or with no account at all.
async function offlineAccountAsync(userId: string) {
  const user = await Meteor.users.findOneAsync(userId);
  // `status!` for the same reason as the unstarted-game job above: holding a Players row
  // means this account has logged in at least once.
  return user && !user.status!.online ? user : null;
}
