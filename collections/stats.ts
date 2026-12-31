import { Mongo } from 'meteor/mongo';
import { AnyOf } from 'meteor/jam:easy-schema';
import { Null } from '../both/easySchemaConfig.ts';
import type { Doc } from '../both/schemas/infer.ts';

// The one document's id.
export const STATS_ID = 'site';

// Who leads in one counter: by its sum, and by its average per game.
const title = {
  total: AnyOf({ userId: String, name: String, value: Number }, Null),
  perGame: AnyOf({ userId: String, name: String, value: Number }, Null),
};

// The site's numbers for the ranking page: one document, rebuilt in place at boot and every
// hour by server/stats.ts, which holds the counting rules. A record with nothing to show is
// null, never absent, so each rebuild writes every key and no old value stays.
const schema = {
  // `String`, not `ID`, which only accepts Meteor's own ids.
  _id: String,
  players: Number,
  games: Number,
  // To one decimal.
  robotsPerGame: Number,
  rounds: Number,
  flags: Number,
  robotsDestroyed: Number,
  // `share` is flags touched out of all the flags its robots could touch, 0..1.
  friendliestBoard: AnyOf({ boardName: String, share: Number }, Null),
  deadliestBoard: AnyOf({ boardName: String, destroyedPerGame: Number }, Null),
  longestGame: AnyOf({ boardName: String, rounds: Number }, Null),
  // Won by the last flag, not by being the last robot left.
  shortestWin: AnyOf({ boardName: String, rounds: Number }, Null),
  // The name at rebuild time, beside the id that finds the current one.
  bestWinRate: AnyOf({ userId: String, name: String, wins: Number, games: Number }, Null),
  mostFlags: AnyOf({ userId: String, name: String, flags: Number }, Null),
  mostDestroyed: AnyOf({ userId: String, name: String, destroyed: Number }, Null),
  // Keyed by the counters of `Players.tally`.
  titles: {
    pushes: title,
    timesPushed: title,
    hitsGiven: title,
    hitsTaken: title,
    pits: title,
    boardDamage: title,
    roundsDown: title,
    optionCards: title,
    beltTiles: title,
    gearTurns: title,
    pusherMoves: title,
  },
  // Twelve, oldest first. `start` is a Monday 00:00 UTC, in epoch milliseconds.
  weeks: [{ start: Number, games: Number }],
  // How many games ended each way.
  endings: { flag: Number, lastRobot: Number, nobody: Number },
  // Three at most, most played first.
  topBoards: [{ boardName: String, games: Number }],
  // Epoch milliseconds.
  builtAt: Number,
};

export type StatsDoc = Doc<typeof schema>;
export type TitleCounter = keyof StatsDoc['titles'];

// `Mongo.Collection`, not the `Meteor.Collection` alias — see the note in
// collections/chat.ts for why the alias silently ignores the schema. No `allow` block: with
// no rule at all, Meteor refuses every write from the client.
export const Stats = new Mongo.Collection<StatsDoc>('stats', { schema });
