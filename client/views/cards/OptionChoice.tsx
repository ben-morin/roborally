// The box a player picks from when their destroyed robot has to lose one of its option cards,
// in place of the chips on their own row.
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { CardLogic } from '../../../both/cardlogic.ts';
import { loseOptionCard } from '../../../both/methods/games.ts';
import { modalAlert } from '../../helper/modalDialogs.ts';

// The scroll margin keeps the last card clear of the phone's chat button.
const BOX =
  'mt-3 max-md:scroll-mb-20 flex flex-col gap-2 rounded-control border border-line bg-raised p-2.5';
const CHOICE =
  'flex min-h-11 w-full flex-col justify-center rounded-control border border-white/22 bg-navy-deep px-3 py-2 text-left text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const CHOICE_ON = 'cursor-pointer hover:border-white/60';
const CHOICE_OFF = 'cursor-not-allowed opacity-45';

export function OptionChoice({ gameId, optionCards }: { gameId: string; optionCards: object }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  // Off while a call is on its way, so a double click sends one answer.
  const [busy, setBusy] = useState(false);

  // On a phone the panel is under the board, and the clock is running. The square and the
  // direction come next, on the board, so the page goes back. A layout effect, because its
  // cleanup runs before the box goes and the shorter page moves the scroll.
  useLayoutEffect(() => {
    const before = window.scrollY;
    box.current?.scrollIntoView({ block: 'nearest' });
    if (window.scrollY === before) return;
    return () => window.scrollTo(0, before);
  }, []);

  const choose = (name: string) => {
    setBusy(true);
    loseOptionCard({ gameId, name })
      .catch((error: Meteor.Error) => {
        // A 409 is an answer that came after the clock's: nothing went wrong.
        if (error.error !== 409) modalAlert(error.reason);
      })
      .finally(() => setBusy(false));
  };

  return (
    <div ref={box} className={BOX} role="group" aria-labelledby={`${id}-ask`}>
      <p id={`${id}-ask`} className="text-sm font-semibold">
        Your robot was destroyed. Choose the option card it loses.
      </p>
      {/* Unknown names are left out, as `OptionCards` leaves them out. */}
      {Object.keys(optionCards)
        .filter((name) => CardLogic.isOptionCard(name))
        .map((name) => (
          <button
            key={name}
            type="button"
            className={`${CHOICE} ${busy ? CHOICE_OFF : CHOICE_ON}`}
            disabled={busy}
            aria-labelledby={`${id}-${name}`}
            aria-describedby={`${id}-${name}-desc`}
            onClick={() => choose(name)}
          >
            <span id={`${id}-${name}`} className="text-sm font-semibold">
              {CardLogic.getOptionTitle(name)}
            </span>
            <span id={`${id}-${name}-desc`} className="text-xs text-white/75">
              {CardLogic.getOptionDesc(name)}
            </span>
          </button>
        ))}
    </div>
  );
}
