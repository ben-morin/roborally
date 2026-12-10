// The owner's X on another player's row: whether it shows, whether it is live, and what the
// confirmation says. `dismissPlayer` is the judge; this keeps the X to what it accepts.

export type DismissState = 'hidden' | 'live' | 'off';

export interface DismissInput {
  // The reader owns the game.
  owner: boolean;
  // The row is the reader's own.
  own: boolean;
  lives: number;
  started: boolean;
  // The game phase is ENDED.
  ended: boolean;
  // The game phase is PROGRAM.
  programming: boolean;
}

export function dismissState({
  owner,
  own,
  lives,
  started,
  ended,
  programming,
}: DismissInput): DismissState {
  if (!owner || own || lives <= 0 || ended) return 'hidden';
  // Exactly when that player could leave: the lobby, and the program phase.
  return started && !programming ? 'off' : 'live';
}

// `living` counts the players with lives left, the one to be removed included.
export function dismissPrompt(name: string, started: boolean, living: number) {
  // One living player or none left ends the game, as the server counts it.
  const ends = started && living - 1 <= 1;
  return `Remove ${name} from the game?${ends ? ' Nobody wins.' : ''}`;
}
