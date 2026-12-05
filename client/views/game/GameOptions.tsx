// The lobby's game options: for now one, timed rounds. The owner picks Off or a round length
// until the game starts; everybody else reads the answer. Shown on the lobby only.
import { useId, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { clockSeconds, ROUND_SECONDS } from '../../../both/clock.ts';
import { setTimedRounds } from '../../../both/methods/games.ts';
import { Games } from '../../../collections/games.ts';
import { modalAlert } from '../../helper/modalDialogs.ts';
import { useRouteParam } from '../useRouteParam.ts';

// Four equal tracks, as wide as the panel allows up to 260px. Four need 180px and the lobby's
// panel bottoms out at 182px, so two by two is a guard against a wider radio, not a layout.
const GROUP =
  'mx-auto grid w-full max-w-[260px] grid-cols-2 gap-1 rounded-2xl bg-raised p-1 @min-[180px]:grid-cols-4 @min-[180px]:rounded-full';
const RADIO =
  'h-8 cursor-pointer rounded-full border-0 px-2 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const RADIO_ON = 'bg-teal text-navy';
const RADIO_OFF = 'bg-transparent text-white/70 hover:bg-raised-hover hover:text-white';
// The answer for everybody who cannot change it, in the look of the owner's checked choice.
const ANSWER =
  'inline-flex h-8 items-center rounded-full bg-teal px-4 text-sm font-semibold whitespace-nowrap text-navy';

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
      <hr className="star-well mt-3 mb-7" />
      <dl>
        <dt id={labelId} className="text-sm font-semibold text-muted">
          Timed rounds
        </dt>
        <dd className="@container mt-2">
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
            <span className={ANSWER}>{seconds === null ? 'Off' : `${seconds} seconds`}</span>
          )}
        </dd>
      </dl>
      {/* Off still has a clock: the last player to program gets one. */}
      <p className="mt-3 mb-0 text-sm text-muted">
        {seconds === null ? 'Last player' : 'All players'}, {clockSeconds(game)} seconds to program.
        Empty registers are filled at random.
      </p>
    </>
  );
}
