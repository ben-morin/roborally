// How tall the board page's floating chat may be, and where its own window opens. No React, no
// DOM.

export const CHAT_MAX_HEIGHT = 480;
/** Less than this shows too few lines, so a short window lets the chat cover the cards. */
export const CHAT_MIN_HEIGHT = 200;
const GAP = 12;

export interface ChatRoom {
  // The chat's fixed left and bottom edges in the window, in pixels.
  left: number;
  bottom: number;
  // The same window's edges of the panel with the reader's own cards.
  own: { right: number; bottom: number };
}

/** Under the reader's own cards where the chat stands over them, else its full height. */
export function chatHeightFor({ left, bottom, own }: ChatRoom): number {
  if (own.right <= left) return CHAT_MAX_HEIGHT;
  const room = Math.floor(bottom - own.bottom - GAP);
  return Math.min(CHAT_MAX_HEIGHT, Math.max(CHAT_MIN_HEIGHT, room));
}

/** The chat's own window: its inside, in pixels. */
export const CHAT_WINDOW = { width: 400, height: 600 };
// The title and address bars a browser adds; more than any of them, so the button stays clear.
const WINDOW_BARS = 64;
// The round button's right and top edges, from the page's right and bottom ones, with the whole
// footer in view: the button's highest.
const BUTTON_RIGHT = 20;
const BUTTON_TOP = 108;

export interface ScreenPlace {
  // The game's window: where it is on the screen, and its size with and without its bars.
  page: {
    left: number;
    top: number;
    outerWidth: number;
    outerHeight: number;
    innerWidth: number;
  };
  // The part of the screen a window may use.
  screen: { left: number; top: number; width: number; height: number };
}

/** Where the chat's window opens on the screen: over its button, and never off the screen. */
export function chatWindowPlace({ page, screen }: ScreenPlace): { left: number; top: number } {
  const { width, height } = CHAT_WINDOW;
  // The bars are at the top; what is left at the sides is one border each.
  const border = (page.outerWidth - page.innerWidth) / 2;
  const right = page.left + page.outerWidth - border - BUTTON_RIGHT;
  const bottom = page.top + page.outerHeight - border - BUTTON_TOP - GAP;
  const within = (value: number, start: number, room: number) =>
    Math.round(Math.max(start, Math.min(value, start + room)));
  return {
    left: within(right - width, screen.left, screen.width - width),
    top: within(bottom - height - WINDOW_BARS, screen.top, screen.height - height - WINDOW_BARS),
  };
}
