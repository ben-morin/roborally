// The order the squares around an archive are offered in to a robot that reenters. It is
// also where the robot lands when its player's clock runs out — the first square on offer —
// so it has to be an order a player can predict: nearest first, then clockwise from straight
// up. Screen coordinates, so up is y - 1.

export type Offset = readonly [dx: number, dy: number];

function steps([dx, dy]: Offset) {
  return Math.abs(dx) + Math.abs(dy);
}

// The clockwise angle from straight up, from 0 up to a full turn.
function clockwiseFromUp([dx, dy]: Offset) {
  const angle = Math.atan2(dx, 0 - dy);
  return angle < 0 ? angle + 2 * Math.PI : angle;
}

/**
 * The offsets of ring `r`, from 1 up: every square exactly `r` away, diagonals included.
 * Ring 1 is up, right, down, left, then the four corners from up-right.
 */
export function ringOrder(r: number): Offset[] {
  const ring: Offset[] = [];
  for (let dx = -r; dx <= r; ++dx) {
    for (let dy = -r; dy <= r; ++dy) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy]);
    }
  }
  return ring.sort((a, b) => steps(a) - steps(b) || clockwiseFromUp(a) - clockwiseFromUp(b));
}
