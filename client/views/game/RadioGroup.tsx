// A row of choices as one radio group, shared by the lobby's two option panels so they
// behave alike: a roving tabindex, and arrows that move the choice as well as the focus (a
// radio group's rule, unlike the tabs'). The caller lays out the track; the radios' look is
// this file's.
import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

const RADIO =
  'h-8 rounded-full border-0 px-2 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const RADIO_CHECKED = 'cursor-pointer bg-teal text-navy';
const RADIO_IDLE =
  'cursor-pointer bg-transparent text-white/70 hover:bg-raised-hover hover:text-white';
const RADIO_OFF = 'cursor-not-allowed bg-transparent text-white/25';

export interface RadioChoice {
  // What the radio says, and so its accessible name.
  label: string;
  disabled?: boolean;
}

export interface RadioGroupProps {
  labelledBy: string;
  // The track: its grid, its width and its shape.
  className: string;
  choices: readonly RadioChoice[];
  // The index of the checked choice, or -1 for none.
  checked: number;
  // Called for a choice that is not checked already.
  onChoose: (index: number) => void;
}

export function RadioGroup({ labelledBy, className, choices, checked, onChoose }: RadioGroupProps) {
  const radioRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const choose = (index: number) => {
    if (index !== checked) onChoose(index);
  };

  // A disabled radio takes no focus, so the one tab stop falls to the first that can.
  const tabStop =
    checked >= 0 && !choices[checked]?.disabled
      ? checked
      : choices.findIndex((choice) => !choice.disabled);

  // From the focused radio, as a native group does, skipping the disabled ones.
  const onKeys = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!forward && !back) return;
    event.preventDefault();
    const step = forward ? 1 : -1;
    let next = index;
    do {
      next = (next + step + choices.length) % choices.length;
    } while (choices[next].disabled && next !== index);
    radioRefs.current[next]?.focus();
    choose(next);
  };

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={className}>
      {choices.map((choice, index) => (
        <button
          key={choice.label}
          type="button"
          role="radio"
          aria-checked={index === checked}
          disabled={choice.disabled}
          // Roving tabindex: the group is one stop, and the arrows move within it.
          tabIndex={index === tabStop ? 0 : -1}
          ref={(element) => {
            radioRefs.current[index] = element;
          }}
          className={`${RADIO} ${
            index === checked ? RADIO_CHECKED : choice.disabled ? RADIO_OFF : RADIO_IDLE
          }`}
          onClick={() => choose(index)}
          onKeyDown={(event) => onKeys(event, index)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
