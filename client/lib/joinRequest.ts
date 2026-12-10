// What the card panel offers a reader with no seat in a started game: a box to ask for one,
// the same box with its button off, the reader's own request, or nothing. The server is the
// judge of every ask; this only keeps the panel from offering a click it would refuse.

export type GuestJoinState = 'hidden' | 'ask' | 'askOff' | 'pending' | 'approved';

// The JOIN_REQUEST_STATUS values; that module constructs the collection, so it cannot be
// imported here.
const PENDING = 'pending';
const APPROVED = 'approved';

export interface GuestJoinInput {
  signedIn: boolean;
  game: {
    started: boolean;
    // The game phase is ENDED.
    ended: boolean;
    joinRequestsClosed?: boolean;
  };
  // The reader has a `Players` row in this game, an eliminated one included.
  hasSeat: boolean;
  // The reader's own request row in this game, in any state.
  request?: { status: string };
  // Both by both/seats.ts, over the players and request rows the client holds.
  freeSeats: number;
  openSeats: number;
  ownerOnline: boolean;
}

/**
 * The order of the checks is the rule. A pending or approved request keeps its box whatever
 * else is true, so the guest can always withdraw or give the seat up; only a reader with no
 * row is turned away by a full game, an offline owner or a game closed to requests.
 */
export function guestJoinState({
  signedIn,
  game,
  hasSeat,
  request,
  freeSeats,
  openSeats,
  ownerOnline,
}: GuestJoinInput): GuestJoinState {
  if (!signedIn || hasSeat || !game.started || game.ended) return 'hidden';
  if (request) {
    if (request.status === PENDING) return 'pending';
    if (request.status === APPROVED) return 'approved';
    // Denied, dismissed or left: the door stays shut, and nothing says why.
    return 'hidden';
  }
  if (freeSeats <= 0 || !ownerOnline || game.joinRequestsClosed) return 'hidden';
  if (openSeats <= 0) return 'askOff';
  return 'ask';
}
