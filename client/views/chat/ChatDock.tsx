// The board page's chat, and a phone's lobby's: a round button in the window's corner, and the panel it opens over the
// page, or over the whole screen of a phone. While it is closed, a player's new line shows as a
// toast and counts on the button. It can also move to a window of its own.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useTracker } from 'meteor/react-meteor-data';
import { openChatWindow, useChatWindowOpen } from '../../helper/chatWindow.ts';
import { modalAlert } from '../../helper/modalDialogs.ts';
import { useMediaQuery } from '../../helper/useMediaQuery.ts';
import { unreadLines } from '../../lib/chat.ts';
import { chatHeightFor } from '../../lib/chatDock.ts';
import { Chat } from '../icons/Chat.tsx';
import { ChevronDown } from '../icons/ChevronDown.tsx';
import { PopOut } from '../icons/PopOut.tsx';
import { useRouteParam } from '../useRouteParam.ts';
import { ChatBox } from './ChatPanel.tsx';
import { ChatSheet } from './ChatSheet.tsx';
import { ChatToasts } from './ChatToasts.tsx';
import { SystemLinesButton } from './SystemLinesButton.tsx';
import { useChatOpen } from './useChatOpen.ts';
import { useChatRoom } from './useChatRoom.ts';

// Under the navbar's `z-10`, and over the footer: `--foot`, from trackFooter.ts, is what shows of it.
const ROUND =
  'fixed bottom-[calc(12px+var(--foot,0px))] z-5 grid cursor-pointer place-items-center rounded-full border border-white/25 bg-brand p-0 text-white shadow-[0_8px_22px_rgba(0,0,0,.5)] hover:bg-[color-mix(in_srgb,var(--color-brand)_88%,white)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';
const BUTTON = `${ROUND} right-5 size-14`;
const PHONE_BUTTON = `${ROUND} right-3 size-12`;
const COUNT =
  'absolute -top-1 -right-1 h-5 min-w-5 rounded-full bg-[#c22a12] px-1.25 text-center text-xs leading-5 font-bold text-white';
// Over the footer: on a laptop the lines need that room. 80px: the navbar and a gap at each end.
const PANEL =
  'fixed right-5 bottom-3 z-5 flex h-[min(var(--chat-height,480px),100dvh_-_80px)] w-80 flex-col rounded-panel border border-white/18 bg-navy px-3 pt-2.5 pb-3 shadow-[0_18px_44px_rgba(0,0,0,.55)]';
const HEAD_BTN =
  'grid size-9 shrink-0 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

export interface ChatDockProps {
  // Under 768px wide.
  phone?: boolean;
}

export function ChatDock({ phone = false }: ChatDockProps) {
  const { open, show, hide } = useChatOpen(phone);
  const gameId = useRouteParam('_id');
  // Put back, the chat window's chat opens here. A phone's page has the full-screen chat alone.
  const inWindow = useChatWindowOpen(gameId, !phone, show);
  // A touch screen has no small windows to move the chat to.
  const canPopOut = useMediaQuery('(hover: hover)');
  const reading = open || inWindow;
  const room = useChatRoom();
  const userId = useTracker(() => Meteor.userId());
  // By id, null until the room lands: what is there by then is old, and so is all an open chat
  // shows, here or in its own window. Set while rendering, so that no old line flashes up as a toast.
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null);
  if (
    !room.loading &&
    (seen === null || (reading && room.lines.some(({ _id }) => !seen.has(_id))))
  ) {
    setSeen(new Set(room.lines.map(({ _id }) => _id)));
  }
  const unread = reading || seen === null ? [] : unreadLines(room.lines, seen, userId);

  const panelRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    // The phone's sheet sets its own.
    if (open && !phone) {
      // No field once the chat has closed for good, after the game's end.
      const field = panelRef.current?.querySelector<HTMLInputElement>('input[name="message"]');
      (field ?? closeRef.current)?.focus();
    } else if (!open && wasOpen.current) {
      buttonRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open, phone]);

  // Keeps the open panel off the reader's own cards, which grow and shrink with the phase.
  useEffect(() => {
    const panel = panelRef.current;
    const list = panel?.closest('.board-page')?.querySelector('.right-scroll');
    const own = list?.previousElementSibling;
    if (!open || !panel || !list || !own || typeof ResizeObserver === 'undefined') return;

    const measure = () => {
      const { left, bottom } = panel.getBoundingClientRect();
      const height = chatHeightFor({ left, bottom, own: own.getBoundingClientRect() });
      panel.style.setProperty('--chat-height', `${height}px`);
    };
    const observer = new ResizeObserver(measure);
    // The list too: a join request over the own panel moves that one without resizing it.
    for (const element of [own, list, document.documentElement]) observer.observe(element);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open, phone]);

  function popOut() {
    if (!gameId) return;
    if (openChatWindow(gameId)) hide();
    else modalAlert('Your browser blocked the chat window. Allow pop-ups here, then try again.');
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') hide();
  }

  return (
    <>
      {!open && (
        <button
          ref={buttonRef}
          type="button"
          className={phone ? PHONE_BUTTON : BUTTON}
          aria-label={inWindow ? 'Show the chat window' : openLabel(unread.length)}
          aria-expanded={inWindow ? undefined : false}
          onClick={inWindow ? popOut : show}
        >
          <Chat size={26} />
          {unread.length > 0 && (
            <span className={COUNT}>{unread.length > 9 ? '9+' : unread.length}</span>
          )}
        </button>
      )}
      <ChatToasts
        lines={unread}
        phone={phone}
        onOpen={show}
        onDismissed={() => buttonRef.current?.focus()}
      />
      {phone ? (
        <ChatSheet room={room} open={open} onClose={hide} />
      ) : (
        // Hidden, not removed: the list keeps its scroll.
        <section
          ref={panelRef}
          className={PANEL}
          style={{ visibility: open ? 'visible' : 'hidden' }}
          aria-label="Chat"
          onKeyDown={onKeyDown}
        >
          <div className="mb-2 flex items-center">
            <h3 className="m-0 mr-auto text-base">Chat</h3>
            <SystemLinesButton />
            {canPopOut && gameId && (
              <button
                type="button"
                className={HEAD_BTN}
                aria-label="Move the chat to its own window"
                title="Move the chat to its own window"
                onClick={popOut}
              >
                <PopOut size={18} />
              </button>
            )}
            <button
              ref={closeRef}
              type="button"
              className={HEAD_BTN}
              aria-label="Close the chat"
              aria-expanded={true}
              onClick={hide}
            >
              <ChevronDown size={18} />
            </button>
          </div>
          <ChatBox room={room} fill shown={open} />
        </section>
      )}
    </>
  );
}

function openLabel(count: number) {
  if (count === 0) return 'Open the chat';
  return `Open the chat, ${count} new message${count === 1 ? '' : 's'}`;
}
