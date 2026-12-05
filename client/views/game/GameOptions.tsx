// The lobby's game options: for now one, timed rounds. The owner picks Off or a round length
// until the game starts; everybody else reads the answer. Shown on the lobby and on board
// select, because choosing a board sends the owner straight back to the lobby.
import { useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { ROUND_SECONDS } from '../../../both/clock.ts';
import { setTimedRounds } from '../../../both/methods/games.ts';
import { Games } from '../../../collections/games.ts';
import { modalAlert } from '../../helper/modalDialogs.ts';
import { useRouteParam } from '../useRouteParam.ts';

// Four equal tracks, as wide as the column allows up to 260px: board select's right column
// leaves 246px inside its panel at full width, and the lobby's 184 in a 768px window.
const GROUP = 'mx-auto grid w-full max-w-[260px] grid-cols-4 gap-1 rounded-full bg-raised p-1';
const RADIO =
  'h-8 cursor-pointer rounded-full border-0 px-2 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const RADIO_ON = 'bg-teal text-navy';
const RADIO_OFF = 'bg-transparent text-white/70 hover:bg-raised-hover hover:text-white';

// Off, then the lengths. The radios' names are contract: the browser journey clicks `60s`
// and `Off`.
const CHOICES = [null, ...ROUND_SECONDS];

export function GameOptions() {
  const gameId = useRouteParam('_id');
  useSubscribe('games');
  const game = useTracker(() => (gameId ? Games.findOne(gameId) : undefined), [gameId]);
  const userId = useTracker(() => Meteor.userId());
  const labelId = useId();
  const radioRefs = useRef<(HTMLButtonElement | null)[]>([]);

  if (!game) return null;

  const seconds = game.timedRounds ? game.roundSeconds : null;
  const checked = CHOICES.findIndex((choice) => choice === seconds);
  // Hidden for the same reasons `setTimedRounds` refuses: not the owner, or too late.
  const canChange = game.userId === userId && !game.started;

  const choose = (index: number) => {
    if (index === checked) return;
    const choice = CHOICES[index];
    // Off keeps the stored length, so turning the option back on starts from it.
    setTimedRounds({
      gameId: game._id,
      timedRounds: choice !== null,
      roundSeconds: choice ?? game.roundSeconds,
    }).catch((error) => modalAlert(error.reason));
  };

  // A radio group's arrows move the choice, not only the focus.
  const onKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !back) return;
    event.preventDefault();
    const next = (index + (forward ? 1 : -1) + CHOICES.length) % CHOICES.length;
    radioRefs.current[next]?.focus();
    choose(next);
  };

  return (
    <>
      <h3 className="mt-0 text-2xl">Game options</h3>
      <dl className="mt-4">
        <dt id={labelId} className="text-sm font-semibold text-muted">
          Timed rounds
        </dt>
        <dd className="mt-2">
          {canChange ? (
            <div role="radiogroup" aria-labelledby={labelId} className={GROUP}>
              {CHOICES.map((choice, index) => (
                <button
                  key={choice ?? 'off'}
                  type="button"
                  role="radio"
                  aria-checked={index === checked}
                  // Roving tabindex: the group is one stop, and the arrows move within it.
                  tabIndex={index === checked ? 0 : -1}
                  ref={(element) => {
                    radioRefs.current[index] = element;
                  }}
                  className={`${RADIO} ${index === checked ? RADIO_ON : RADIO_OFF}`}
                  onClick={() => choose(index)}
                  onKeyDown={(event) => onKeys(event, index)}
                >
                  {choice === null ? 'Off' : `${choice}s`}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-base font-semibold">
              {seconds === null ? 'Off' : `${seconds} seconds`}
            </span>
          )}
        </dd>
      </dl>
      {seconds !== null && (
        <p className="mt-3 mb-0 text-sm text-muted">
          Every round, {seconds} seconds to program. Empty registers are filled at random.
        </p>
      )}
    </>
  );
}
