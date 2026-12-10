import { Mongo } from 'meteor/mongo';
import { AnyOf } from 'meteor/jam:easy-schema';
import { Null } from '../both/easySchemaConfig.ts';
import type { Doc } from '../both/schemas/infer.ts';

// A guest's request for a seat in a started game, and the owner's answer. Rows go with
// their game (`removeWithChildrenAsync`) and with their account (`adminDeleteUser`). A
// denied, dismissed or left row stays for the game's life: it is what keeps that user out.
export const JOIN_REQUEST_STATUS = {
  PENDING: 'pending',
  APPROVED: 'approved',
  DENIED: 'denied',
  // The owner removed this user from the game.
  DISMISSED: 'dismissed',
  // This user left the started game, or went offline and was removed, and may not come back
  // with a new robot.
  LEFT: 'left',
} as const;

const schema = {
  // `<gameId>:<userId>`: one row per user and game, so a second tab asking in the same
  // instant is refused by Mongo. `String`, not `ID`, which only accepts Meteor's own ids.
  _id: String,
  gameId: String,
  userId: String,
  // The display name when the row was written, for the chat lines.
  name: String,
  // One of JOIN_REQUEST_STATUS. A plain string, like the game's phases.
  status: String,
  // Epoch milliseconds, like Chat's `submitted`.
  askedAt: Number,
  // Epoch milliseconds of the owner's answer; null while the request waits.
  answeredAt: AnyOf(Number, Null),
};

export type JoinRequestDoc = Doc<typeof schema>;

export function joinRequestId(gameId: string, userId: string) {
  return `${gameId}:${userId}`;
}

// `Mongo.Collection`, not the `Meteor.Collection` alias — see the note in
// collections/chat.ts for why the alias silently ignores the schema. No `allow` block, as
// `Games`: with no rule at all, Meteor refuses every write from the client.
export const JoinRequests = new Mongo.Collection<JoinRequestDoc>('joinRequests', { schema });
