// What the card panel offers a reader with no seat. The order of the checks is the rule: what
// hides every box first, then the reader's own row, and only then what turns a reader with no
// row away. The statuses come from the collection module, so a renamed one fails here.
import { describe, expect, it } from 'vitest';
import { guestJoinState } from '../../client/lib/joinRequest.ts';
import { JOIN_REQUEST_STATUS } from '../../collections/joinRequests.ts';

const { PENDING, APPROVED, DENIED, DISMISSED, LEFT } = JOIN_REQUEST_STATUS;

// A signed-in onlooker on a running game with two free seats nobody asked for, the owner here.
function state(overrides = {}, game = {}) {
  return guestJoinState({
    signedIn: true,
    game: { started: true, ended: false, ...game },
    hasSeat: false,
    freeSeats: 2,
    openSeats: 2,
    ownerOnline: true,
    ...overrides,
  });
}

describe('guestJoinState', () => {
  it('offers the ask while a free seat has no request', () => {
    expect(state()).toBe('ask');
  });

  it('turns the ask off while every free seat has a request', () => {
    expect(state({ freeSeats: 1, openSeats: 0 })).toBe('askOff');
  });

  it('shows the reader their pending request', () => {
    expect(state({ request: { status: PENDING }, openSeats: 1 })).toBe('pending');
  });

  it('shows the reader their approval', () => {
    expect(state({ request: { status: APPROVED }, freeSeats: 1, openSeats: 1 })).toBe('approved');
  });

  describe('hides every box', () => {
    it.each([
      ['signed out', { signedIn: false }, {}],
      ['a seat already held', { hasSeat: true }, {}],
      ['a game not started', {}, { started: false }],
      ['a game that has ended', {}, { ended: true }],
    ])('for %s', (_case, overrides, game) => {
      expect(state(overrides, game)).toBe('hidden');
      // A row of their own does not bring the box back.
      expect(state({ ...overrides, request: { status: PENDING } }, game)).toBe('hidden');
      expect(state({ ...overrides, request: { status: APPROVED } }, game)).toBe('hidden');
    });
  });

  describe('hides the box for a denied, removed or departed reader, with room to ask', () => {
    it.each([
      ['denied', DENIED],
      ['dismissed', DISMISSED],
      ['left', LEFT],
    ])('%s', (_case, status) => {
      expect(state({ request: { status } })).toBe('hidden');
    });
  });

  describe('hides the box from a reader with no row', () => {
    it.each([
      ['no free seat', { freeSeats: 0, openSeats: 0 }, {}],
      ['the owner offline', { ownerOnline: false }, {}],
      ['a game closed to requests', {}, { joinRequestsClosed: true }],
    ])('for %s', (_case, overrides, game) => {
      expect(state(overrides, game)).toBe('hidden');
    });

    it('for the owner offline or a closed game, even with every free seat asked for', () => {
      expect(state({ freeSeats: 1, openSeats: 0, ownerOnline: false })).toBe('hidden');
      expect(state({ freeSeats: 1, openSeats: 0 }, { joinRequestsClosed: true })).toBe('hidden');
    });
  });

  // The guest keeps Cancel request and Give up seat whatever happened since they asked.
  describe.each([
    ['pending', PENDING],
    ['approved', APPROVED],
  ])('keeps a %s box', (expected, status) => {
    const request = { status };

    it('when the last seat was just approved', () => {
      expect(state({ request, freeSeats: 0, openSeats: 0 })).toBe(expected);
    });

    it('when requests were just disabled', () => {
      expect(state({ request }, { joinRequestsClosed: true })).toBe(expected);
    });

    it('when the owner went offline', () => {
      expect(state({ request, ownerOnline: false })).toBe(expected);
    });
  });
});
