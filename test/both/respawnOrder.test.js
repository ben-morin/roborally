// The order a robot's squares are offered in, and so where it lands when its player's clock
// runs out: nearest first, then clockwise from straight up. Up is y - 1.
import { describe, expect, it } from 'vitest';
import { ringOrder } from '../../both/respawnOrder.ts';

const U = [0, -1];
const R = [1, 0];
const D = [0, 1];
const L = [-1, 0];

describe('ringOrder', () => {
  it('walks ring 1 up, right, down, left, then the corners from up-right', () => {
    expect(ringOrder(1)).toEqual([U, R, D, L, [1, -1], [1, 1], [-1, 1], [-1, -1]]);
  });

  it('walks ring 2 the same way round: the straights, the squares between, the corners', () => {
    expect(ringOrder(2)).toEqual([
      // U2, R2, D2, L2
      [0, -2],
      [2, 0],
      [0, 2],
      [-2, 0],
      // The eight between them, from the one right of U2.
      [1, -2],
      [2, -1],
      [2, 1],
      [1, 2],
      [-1, 2],
      [-2, 1],
      [-2, -1],
      [-1, -2],
      // The corners, from up-right.
      [2, -2],
      [2, 2],
      [-2, 2],
      [-2, -2],
    ]);
  });

  it.each([1, 2, 3, 4, 7])('holds every square of ring %i once and no other', (r) => {
    const ring = ringOrder(r);
    expect(ring).toHaveLength(8 * r);
    expect(new Set(ring.map(([dx, dy]) => `${dx},${dy}`)).size).toBe(8 * r);
    for (const [dx, dy] of ring) expect(Math.max(Math.abs(dx), Math.abs(dy))).toBe(r);
  });

  it.each([3, 4, 7])('starts ring %i straight up and never steps back toward the archive', (r) => {
    const ring = ringOrder(r);
    expect(ring.slice(0, 4)).toEqual([
      [0, -r],
      [r, 0],
      [0, r],
      [-r, 0],
    ]);
    const steps = ring.map(([dx, dy]) => Math.abs(dx) + Math.abs(dy));
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
  });
});
