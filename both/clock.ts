import type { GameDoc } from '../collections/games.ts';
import { GameLogic } from './gamelogic.ts';

// The round lengths, in seconds, the owner of a timed game can choose from.
export const ROUND_SECONDS = [30, 60, 90] as const;

export function isRoundSeconds(seconds: number) {
  return ROUND_SECONDS.some((choice) => choice === seconds);
}

// How long this game's programming clock runs, in seconds: the length the owner chose in a
// timed game, the fixed last-player clock in an untimed one. The one rule every reader of
// a clock's length goes through — the deal, the boot, the timer cron and the card panel.
export function clockSeconds(game: Pick<GameDoc, 'timedRounds' | 'roundSeconds'>) {
  return game.timedRounds ? game.roundSeconds : GameLogic.TIMER;
}
