// The board page's chat in a window of its own: opening it, and how the two windows tell each
// other what the chat is doing. A channel, not the `window.open` handle, which a reload of the
// game's page loses.
import { useEffect, useState } from 'react';
import { CHAT_WINDOW, chatWindowPlace } from '../lib/chatDock.ts';
import { paths } from '../views/routes.ts';

// `ask`: a game page wants to know. `here`, `closed`: the chat window's news. `back`: the
// chat window is about to close, and the game page opens its own chat. `left`, `unloading`: a
// game page is going, the second perhaps only to load again. `anyone`: the chat window looks
// for another one, which answers with `ask`. `close`: the game page wants the chat window gone.
type ChatWindowNews =
  'ask' | 'here' | 'closed' | 'back' | 'left' | 'unloading' | 'anyone' | 'close';

/** How long the chat window waits for another game page once one has gone, in milliseconds. */
export const LEFT_WAIT_MS = 300;
export const RELOAD_WAIT_MS = 10_000;

function openChannel(gameId: string, hear: (news: ChatWindowNews) => void) {
  const channel = new BroadcastChannel(`roborally-chat-${gameId}`);
  channel.onmessage = (event: MessageEvent<ChatWindowNews>) => hear(event.data);
  return {
    tell: (news: ChatWindowNews) => channel.postMessage(news),
    close: () => channel.close(),
  };
}

// The window just opened, until its page has loaded and its size can be checked.
let opening: { popup: Window; left: number; top: number } | null = null;

function placeOnScreen() {
  // Every browser has these two; the standard, and so the type, does not.
  const { availLeft = 0, availTop = 0 } = window.screen as Screen & {
    availLeft?: number;
    availTop?: number;
  };
  return chatWindowPlace({
    page: {
      left: window.screenX,
      top: window.screenY,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      innerWidth: window.innerWidth,
    },
    screen: {
      left: availLeft,
      top: availTop,
      width: window.screen.availWidth,
      height: window.screen.availHeight,
    },
  });
}

// Safari can open the window as big as the game's, whatever size was asked for.
function fixSize() {
  if (!opening) return;
  const { popup, left, top } = opening;
  opening = null;
  const { width, height } = CHAT_WINDOW;
  if (popup.closed || (popup.innerWidth <= width + 50 && popup.innerHeight <= height + 50)) return;
  popup.resizeTo(
    width + popup.outerWidth - popup.innerWidth,
    height + popup.outerHeight - popup.innerHeight
  );
  popup.moveTo(left, top);
}

/** Opens the game's chat window, or brings the open one forward. False when it was blocked. */
export function openChatWindow(gameId: string): boolean {
  const url = paths.chatWindow(gameId);
  // An empty address finds the window by its name without loading it again.
  const { left, top } = placeOnScreen();
  const size = `width=${CHAT_WINDOW.width},height=${CHAT_WINDOW.height}`;
  const popup = window.open('', `chat-${gameId}`, `popup,${size},left=${left},top=${top}`);
  if (!popup) return false;
  if (popup.location.pathname !== url) {
    popup.location.replace(url);
    opening = { popup, left, top };
  }
  popup.focus();
  return true;
}

/**
 * For the game's page: whether its chat stands in a window of its own. Where `allowed` is false
 * it may not, and one that is there is closed.
 */
export function useChatWindowOpen(
  gameId: string | undefined,
  allowed: boolean,
  onBack: () => void
): boolean {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!gameId) return;
    const channel = openChannel(gameId, (news) => {
      if (news === 'here') {
        fixSize();
        setIsOpen(true);
      }
      if (news === 'closed' || news === 'back') setIsOpen(false);
      if (news === 'back') onBack();
      // There may be a second one, which answers.
      if (news === 'closed') channel.tell('ask');
    });
    channel.tell('ask');
    return () => {
      channel.close();
      setIsOpen(false);
    };
  }, [gameId, onBack]);

  useEffect(() => {
    if (!gameId || allowed || !isOpen) return;
    const channel = openChannel(gameId, () => {});
    channel.tell('close');
    channel.close();
  }, [gameId, allowed, isOpen]);

  // A tab the reader opened by hand stays, and must not keep the page's own chat away.
  return isOpen && allowed;
}

/** For the game's page at any width: tells the chat window when it goes, so that it goes too. */
export function useTellChatWindow(gameId: string | undefined) {
  useEffect(() => {
    if (!gameId) return;
    const channel = openChannel(gameId, (news) => {
      if (news === 'anyone') channel.tell('ask');
    });
    // Also calls off the closing that a reload of this page set off.
    channel.tell('ask');
    const onHide = () => channel.tell('unloading');
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) channel.tell('ask');
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      channel.tell('left');
      channel.close();
    };
  }, [gameId]);
}

/** For the chat window: says it is there until it goes, and goes with the last page of its game. Returns the way back to the game. */
export function useBeChatWindow(gameId: string): () => void {
  useEffect(() => {
    // A closing window can still hear the `ask` its own `closed` sets off, and must not answer.
    let hidden = false;
    let closing: ReturnType<typeof setTimeout> | undefined;
    const channel = openChannel(gameId, (news) => {
      if (news === 'ask') {
        clearTimeout(closing);
        if (!hidden) channel.tell('here');
      }
      if (news === 'close') window.close();
      if (news === 'left' || news === 'unloading') {
        clearTimeout(closing);
        // Does nothing in a tab the reader opened by hand, which is right: it stays.
        closing = setTimeout(() => window.close(), news === 'left' ? LEFT_WAIT_MS : RELOAD_WAIT_MS);
        channel.tell('anyone');
      }
    });
    channel.tell('here');
    // The browser runs no cleanup when a window closes.
    const onHide = () => {
      hidden = true;
      channel.tell('closed');
    };
    // Back from the browser's page cache, with no new load.
    const onShow = () => {
      if (!hidden) return;
      hidden = false;
      channel.tell('here');
    };
    window.addEventListener('pagehide', onHide);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('pageshow', onShow);
      clearTimeout(closing);
      channel.tell('closed');
      channel.close();
    };
  }, [gameId]);

  return () => {
    const channel = openChannel(gameId, () => {});
    channel.tell('back');
    channel.close();
  };
}
