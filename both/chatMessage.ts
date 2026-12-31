// The shape a chat message must have, and how many a reader gets: no Meteor, no database, so the chat
// box's `maxLength` holds the same limit the server checks.

// Every visitor to a room downloads its last page of lines, so one line has to stay small.
export const CHAT_MESSAGE_MAX = 500;

/** The lines a room opens with, and the older ones each trip to its top adds. */
export const CHAT_PAGE = 100;
/** The most one reader may ask for: each open chat costs the server a query of this size. */
export const CHAT_LINES_MAX = 1000;

/** `null` when the trimmed message has the right shape, otherwise the message to show. */
export function chatMessageProblem(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed) return 'Message cannot be empty.';
  if (trimmed.length > CHAT_MESSAGE_MAX) {
    return `Message must be at most ${CHAT_MESSAGE_MAX} characters long.`;
  }
  return null;
}
