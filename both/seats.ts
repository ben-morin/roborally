// The seat rule of a started game, for the methods that let a guest ask for a seat, the deal
// that seats an approved one, and the guest's panel alike. Pure on purpose: no collection and
// no Meteor import, so the client and both/gamestate.ts can use it without the method
// modules, and it can join no import cycle.

// The cards one hand holds. `CardLogic._MAX_NUMBER_OF_CARDS`, which cannot be imported here:
// both/cardlogic.ts brings the collections with it.
const HAND_SIZE = 9;

// The two request states that hold a place. The JOIN_REQUEST_STATUS values; that module
// constructs the collection, so it cannot be imported here either.
const APPROVED = 'approved';
const PENDING = 'pending';

export interface SeatGame {
  max_player: number;
  // Written by the claim that starts the game; absent before it.
  deckSize?: number;
}

export interface SeatBoard {
  startpoints: readonly unknown[];
}

export interface SeatRequest {
  status: string;
}

// How many robots the game holds at once: the game's own maximum, the board's start points,
// and the hands the deck fixed at the start covers, beside the one card `extra_memory` adds.
// An 84-card deck covers nine.
export function seatLimit(game: SeatGame, board: SeatBoard) {
  // No deck before the start: the start sizes one to the seats.
  const hands =
    game.deckSize === undefined ? Infinity : Math.floor((game.deckSize - 1) / HAND_SIZE);
  return Math.min(game.max_player, board.startpoints.length, hands);
}

function countStatus(requests: readonly SeatRequest[], status: string) {
  return requests.filter((request) => request.status === status).length;
}

// Seats nobody holds and nobody was let into. Counted by the status named, never by "not
// denied": a denied or a dismissed row is no seat.
export function freeSeats(
  limit: number,
  players: readonly unknown[],
  requests: readonly SeatRequest[]
) {
  return Math.max(0, limit - players.length - countStatus(requests, APPROVED));
}

// Free seats no request waits for: how many more guests may ask.
export function openSeats(
  limit: number,
  players: readonly unknown[],
  requests: readonly SeatRequest[]
) {
  return Math.max(0, freeSeats(limit, players, requests) - countStatus(requests, PENDING));
}

// The robot a new player gets, which is also the index of its start point: the lowest number
// below the limit that no player holds, or null when every one is taken. `robotId` is stored
// as a string, so it is compared as a number.
export function freeRobotId(
  board: SeatBoard,
  players: readonly { robotId?: string }[],
  limit: number
) {
  const held = new Set(players.map((player) => Number(player.robotId)));
  const end = Math.min(limit, board.startpoints.length);
  for (let n = 0; n < end; n++) {
    if (!held.has(n)) return n;
  }
  return null;
}
