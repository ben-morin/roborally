// The room's messages and the send form.
// Replaces the `chat` template. `ChatPanel` rather than `Chat` because the collection this
// file reads is `Chat` — the clash `players` → `PlayerList` solved at step 4.
import { useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import type { FormEvent } from 'react';
import { useTracker } from 'meteor/react-meteor-data';
import { CHAT_MESSAGE_MAX } from '../../../both/chatMessage.ts';
import { addMessage, chatClosesAt } from '../../../both/methods/chat.ts';
import { Games } from '../../../collections/games.ts';
import { modalAlert } from '../../helper/modalDialogs.ts';
import { useRouteParam } from '../useRouteParam.ts';
import { ChatLines } from './ChatLines.tsx';
import { SystemLinesButton } from './SystemLinesButton.tsx';
import { useSystemLines } from './useSystemLines.ts';
import { useChatRoom } from './useChatRoom.ts';
import type { ChatRoom } from './useChatRoom.ts';

const FIELD =
  'w-full min-w-0 rounded-control border border-white/16 bg-raised text-base text-white placeholder:text-muted focus:border-teal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const INPUT = `${FIELD} h-12 px-3.5`;
const INPUT_FILL = `${FIELD} h-10 px-3 max-md:h-11`;
const SUBMIT =
  'shrink-0 cursor-pointer rounded-control border-0 bg-brand font-semibold text-white hover:bg-[color-mix(in_srgb,var(--color-brand)_88%,white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const SEND = `${SUBMIT} h-12 px-4 text-base`;
const SEND_FILL = `${SUBMIT} h-10 px-3.5 text-sm max-md:h-11`;
// The form's height, so nothing moves when the chat closes. The rule inside needs `w-full`:
// a flex column's auto side margins would shrink the empty rule to nothing but its star.
const CLOSED = 'mt-4 flex h-12 flex-col justify-center';
const CLOSED_FILL = 'mt-2.5 flex h-10 flex-col justify-center max-md:h-11';

// Whether the time `at` has come, rendering again once when it does.
function useReached(at: number | undefined) {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (at === undefined) return () => {};
      const timer = setTimeout(notify, Math.max(0, at - Date.now()));
      return () => clearTimeout(timer);
    },
    [at]
  );
  return useSyncExternalStore(subscribe, () => at !== undefined && Date.now() >= at);
}

export function ChatPanel() {
  return <ChatBox room={useChatRoom()} />;
}

export interface ChatBoxProps {
  room: ChatRoom;
  // Takes the height its flex column gives it, under a heading of the caller's.
  fill?: boolean;
}

/** The chat over a feed the caller holds: the board page's corner reads it while closed. */
export function ChatBox({ room, fill = false }: ChatBoxProps) {
  const { roomId, loading, lines, draft, setDraft } = room;
  const routeGameId = useRouteParam('_id');
  const [systemShown] = useSystemLines();
  // The site's chat has no system lines, and no button for them.
  const messages =
    systemShown || !routeGameId ? lines : lines.filter((line) => line.author !== undefined);
  const game = useTracker(
    () => (routeGameId ? Games.findOne(routeGameId) : undefined),
    [routeGameId]
  );
  const userId = useTracker(() => Meteor.userId());
  // `addMessage` refuses a message from this moment on, so the form goes with it.
  const chatClosed = useReached(game && chatClosesAt(game));

  const scroller = useRef<HTMLDivElement>(null);
  const landed = useRef(false);

  // The `onRendered` this replaced glided down from the oldest line on every load. Now the
  // room's first landing jumps before paint, and only a line that comes after it glides.
  useLayoutEffect(() => {
    const printer = scroller.current;
    if (loading || !printer) {
      landed.current = false;
      return;
    }
    printer.scrollTo({
      top: printer.scrollHeight,
      behavior: landed.current ? 'smooth' : 'instant',
    });
    landed.current = true;
  }, [messages.length, loading]);

  // A shorter list keeps its top line, which would push the newest ones out of sight.
  useEffect(() => {
    const printer = scroller.current;
    if (!fill || !printer || typeof ResizeObserver === 'undefined') return;

    let atEnd = true;
    let height = printer.clientHeight;
    const onScroll = () => {
      // Already shorter, and not yet moved for it: this says nothing of where the reader was.
      if (printer.clientHeight !== height) return;
      atEnd = printer.scrollHeight - printer.clientHeight - printer.scrollTop < 8;
    };
    const observer = new ResizeObserver(() => {
      height = printer.clientHeight;
      // A hidden list forgets its place; it shows its end when it is back.
      if (height === 0) atEnd = true;
      if (atEnd) printer.scrollTo({ top: printer.scrollHeight, behavior: 'instant' });
    });
    printer.addEventListener('scroll', onScroll);
    observer.observe(printer);
    return () => {
      printer.removeEventListener('scroll', onScroll);
      observer.disconnect();
    };
  }, [fill]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Only spaces counts as empty; the server refuses it too.
    if (!draft.trim()) return;

    addMessage({ gameId: roomId, message: draft }).then(
      () => setDraft(''),
      (error) => modalAlert(error.reason)
    );
  }

  return (
    <>
      <div className={fill ? 'chat m-0 flex min-h-0 w-full flex-1 flex-col' : 'chat'}>
        {!fill && (
          <>
            <h3 className="mt-0 text-lg">Chat</h3>
            {routeGameId && (
              <div className="absolute -top-1 right-0">
                <SystemLinesButton />
              </div>
            )}
            <hr className="star-well mt-3 mb-7" />
          </>
        )}
        <div
          className={`messages-well rounded-control bg-raised${fill ? ' flex min-h-0 flex-1 flex-col' : ''}`}
        >
          <div
            ref={scroller}
            className={`messages text-sm leading-[1.45]${fill ? ' h-auto min-h-0 flex-1 overscroll-contain' : ''}`}
          >
            <div className="messages-lines">
              {/* The lines arrive in batches, so the room stays empty until they are all in. */}
              <ChatLines lines={loading ? [] : messages} viewerId={userId} />
            </div>
          </div>
        </div>
      </div>
      {chatClosed ? (
        <div className={fill ? CLOSED_FILL : CLOSED}>
          {/* Only the rule shows; a screen reader still hears why the form went. */}
          <hr className="star-well my-0 w-full" />
          <p className="sr-only">Chat closed</p>
        </div>
      ) : (
        <form className={fill ? 'mt-2.5 flex gap-2' : 'mt-4 flex gap-2'} onSubmit={onSubmit}>
          <input
            className={fill ? INPUT_FILL : INPUT}
            name="message"
            type="text"
            placeholder="Enter a message"
            maxLength={CHAT_MESSAGE_MAX}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <input className={fill ? SEND_FILL : SEND} type="submit" value="Send" />
        </form>
      )}
    </>
  );
}
