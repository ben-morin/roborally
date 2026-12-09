import { setInBootGrace } from '../both/gamestate.ts';

// When this process came up, stamped once from `Meteor.startup` in server/main.ts before
// the cron scheduler starts. It lives here rather than on the entry point because three
// unrelated things read it and none should have to import the entry point:
//
// - `Clean up abandoned games` sits out a grace after boot, because mizzao:user-status
//   marks every user offline in its own startup hook and clients need seconds to reconnect.
// - the deal that seats an approved guest passes an offline one over in the same grace.
// - the board nudge in server/resume.ts treats a game whose last claim predates boot as one
//   no driver in this process can be holding.
//
// Zero until it is stamped. That is the value the nudge wants if it somehow runs first — no
// real `lastStepAt` is earlier than the epoch, so it declines rather than resuming a game
// blind. The grace is unaffected: the scheduler starts later in the same startup block, and
// the boot sweep that replays a stalled deal runs after the stamp there too.
let bootedAt = 0;

export function markBooted(at = Date.now()) {
  bootedAt = at;
}

export function bootedAtMs() {
  return bootedAt;
}

// mizzao:user-status marks every user offline in its own startup hook, and clients take
// a few seconds to reconnect — after a long outage, up to five minutes of DDP back-off.
// Until they do, every player looks gone, so the two readers above that act on presence sit
// out this grace from `bootedAt`: a restart must not take every player out of every game, nor
// an approved guest's seat.
//
// `Meteor.settings.BOOT_GRACE_SEC` overrides the five minutes — in seconds, because the
// value is written by hand and nobody should have to count zeroes to set ten seconds. It is
// there for test runs, which have neither the reconnect back-off the default is measured
// against nor the patience to sit out five minutes to watch the abandoned-game job do
// anything; test/e2e/settings.json sets it. Leave it unset in production.
const DEFAULT_BOOT_GRACE_SEC = 5 * 60;

// Read per call rather than once at load, so a nonsense value cannot be baked in for the
// life of the process and a test can change it between cases.
export function bootGraceMs() {
  const configured = Meteor.settings?.BOOT_GRACE_SEC;
  const seconds =
    typeof configured === 'number' && configured >= 0 ? configured : DEFAULT_BOOT_GRACE_SEC;
  return seconds * 1000;
}

export function inBootGrace() {
  return Date.now() - bootedAt < bootGraceMs();
}

// both/gamestate.ts seats approved guests at the deal and needs this rule, but cannot import
// a server-only module. Hand it the implementation instead, as server/highscores.ts does.
setInBootGrace(inBootGrace);
