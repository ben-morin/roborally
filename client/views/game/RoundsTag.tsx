// A timed game's round length as a small pill beside its name, on the game list and the games
// manager; nothing for an untimed game.
import type { GameDoc } from '../../../collections/games.ts';

// Its own color, so a row's hover teal stays on the name.
const TAG =
  'ml-2 inline-flex h-[22px] shrink-0 items-center rounded-full border border-line px-2 text-xs font-semibold whitespace-nowrap text-muted';

export function RoundsTag({ game }: { game: Pick<GameDoc, 'timedRounds' | 'roundSeconds'> }) {
  if (!game.timedRounds) return null;
  return (
    <span className={TAG} title={`${game.roundSeconds}-second rounds`}>
      {/* Read out in words, where the visible "60s" would be read as a decade. */}
      <span aria-hidden="true">{game.roundSeconds}s</span>
      <span className="sr-only">{game.roundSeconds}-second rounds</span>
    </span>
  );
}
