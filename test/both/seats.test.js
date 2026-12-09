// The seat rule of a started game: how many robots it holds, how many seats are free, how
// many more guests may ask, and which robot a new player gets.
import { describe, expect, it } from 'vitest';
import { CardLogic } from '../../both/cardlogic.ts';
import { freeRobotId, freeSeats, openSeats, seatLimit } from '../../both/seats.ts';
import { JOIN_REQUEST_STATUS } from '../../collections/joinRequests.ts';

const { PENDING, APPROVED, DENIED, DISMISSED } = JOIN_REQUEST_STATUS;

const board = (starts) => ({ startpoints: Array.from({ length: starts }, (_, i) => ({ i })) });
const seated = (count) => Array.from({ length: count }, (_, i) => ({ robotId: String(i) }));
const rows = (...statuses) => statuses.map((status) => ({ status }));

describe('seatLimit', () => {
  it("takes the game's own maximum when it is the lowest", () => {
    expect(seatLimit({ max_player: 4, deckSize: 84 }, board(8))).toBe(4);
  });

  it("takes the board's start points when they are the fewest", () => {
    expect(seatLimit({ max_player: 8, deckSize: 84 }, board(6))).toBe(6);
  });

  it('seats nine on an 84-card deck, however many start points the board has', () => {
    expect(CardLogic.deckSizeFor(8)).toBe(84);
    expect(seatLimit({ max_player: 12, deckSize: 84 }, board(12))).toBe(9);
    // The 126-card deck covers more than any board seats.
    expect(seatLimit({ max_player: 12, deckSize: CardLogic.deckSizeFor(12) }, board(12))).toBe(12);
  });

  it('counts a hand as the cards CardLogic deals, plus the one extra_memory adds', () => {
    const hand = CardLogic._MAX_NUMBER_OF_CARDS;
    expect(seatLimit({ max_player: 99, deckSize: hand * 5 + 1 }, board(99))).toBe(5);
    expect(seatLimit({ max_player: 99, deckSize: hand * 5 }, board(99))).toBe(4);
  });

  it('leaves the deck out before the start, when there is none yet', () => {
    expect(seatLimit({ max_player: 12 }, board(12))).toBe(12);
  });
});

describe('freeSeats', () => {
  it('is the limit less the seated players and the approved requests', () => {
    expect(freeSeats(5, seated(2), rows(APPROVED))).toBe(2);
  });

  it('counts no seat for a pending, a denied or a dismissed request', () => {
    expect(freeSeats(5, seated(2), rows(PENDING, DENIED, DISMISSED))).toBe(3);
  });

  it('is never below zero', () => {
    expect(freeSeats(2, seated(2), rows(APPROVED))).toBe(0);
  });
});

describe('openSeats', () => {
  it('is the free seats less the pending requests', () => {
    expect(openSeats(5, seated(1), rows(APPROVED, PENDING))).toBe(2);
  });

  it('counts no place for a denied or a dismissed request', () => {
    expect(openSeats(3, seated(1), rows(DENIED, DISMISSED))).toBe(2);
    expect(openSeats(3, seated(1), rows(DISMISSED, PENDING))).toBe(1);
  });

  it('is never below zero', () => {
    expect(openSeats(2, seated(1), rows(PENDING, PENDING))).toBe(0);
  });
});

describe('freeRobotId', () => {
  it('gives the next number after the seated robots', () => {
    expect(freeRobotId(board(8), seated(3), 8)).toBe(3);
  });

  it('gives the lowest number a leave freed', () => {
    const players = [{ robotId: '0' }, { robotId: '2' }, { robotId: '1' }, { robotId: '4' }];
    expect(freeRobotId(board(8), players.slice(1), 8)).toBe(0);
    expect(freeRobotId(board(8), [players[0], players[1], players[3]], 8)).toBe(1);
  });

  it('compares the stored strings as numbers', () => {
    const players = seated(10).filter((p) => p.robotId !== '9');
    expect(freeRobotId(board(12), players, 12)).toBe(9);
  });

  it('finds nothing at or past the limit or the start points', () => {
    expect(freeRobotId(board(8), seated(3), 3)).toBeNull();
    expect(freeRobotId(board(3), seated(3), 8)).toBeNull();
  });

  it('ignores a player with no robot yet', () => {
    expect(freeRobotId(board(8), [{}, { robotId: '0' }], 8)).toBe(1);
  });
});
