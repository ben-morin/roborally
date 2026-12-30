// The site's dark or light look, each account's own choice. Pure, so the method checks a value
// against the same list the form offers.

/** `auto` is as the phone or computer has it. */
export const APPEARANCES = ['auto', 'light', 'dark'] as const;

export type Appearance = (typeof APPEARANCES)[number];

export const DEFAULT_APPEARANCE: Appearance = 'auto';

export function isAppearance(value: unknown): value is Appearance {
  return APPEARANCES.some((appearance) => appearance === value);
}

/** The account's choice, or the default with none, or with one a later release dropped. */
export function appearanceFor(stored: unknown): Appearance {
  return isAppearance(stored) ? stored : DEFAULT_APPEARANCE;
}
