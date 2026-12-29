// How long a new chat line shows over a game's chat button, each account's own choice. Pure, so
// the method checks a value against the same list the form offers.

/** In seconds; 0 is off. */
export const CHAT_TOAST_CHOICES = [0, 2, 4, 6] as const;

export type ChatToastSeconds = (typeof CHAT_TOAST_CHOICES)[number];

export const DEFAULT_CHAT_TOAST_SECONDS: ChatToastSeconds = 6;

export function isChatToastSeconds(value: unknown): value is ChatToastSeconds {
  return CHAT_TOAST_CHOICES.some((seconds) => seconds === value);
}

/** The account's choice, or the default with none, or with one a later release dropped. */
export function chatToastSecondsFor(stored: unknown): ChatToastSeconds {
  return isChatToastSeconds(stored) ? stored : DEFAULT_CHAT_TOAST_SECONDS;
}
