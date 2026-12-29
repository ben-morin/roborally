// `/board/:_id/chat`: a game's chat alone, for the small window the board page opens. Outside
// the app's layout, so it brings the names feed and the dialog itself.
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { Games } from '../../../collections/games.ts';
import { useBeChatWindow } from '../../helper/chatWindow.ts';
import { ChatBox } from '../chat/ChatPanel.tsx';
import { SystemLinesButton } from '../chat/SystemLinesButton.tsx';
import { useChatRoom } from '../chat/useChatRoom.ts';
import { useGameFeed } from '../game/useGameFeed.ts';
import { PopIn } from '../icons/PopIn.tsx';
import { Modal } from '../layout/Modal.tsx';
import { paths } from '../routes.ts';
import { UserNamesReady } from '../users/UserName.tsx';
import { useRouteParam } from '../useRouteParam.ts';

const GHOST =
  'inline-flex h-9 shrink-0 cursor-pointer items-center justify-center rounded-control border border-white/22 bg-transparent px-3 text-sm font-semibold text-white hover:border-white/40 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
// The corner chat's own heading button, whose opposite this is.
const PUT_BACK =
  'grid size-9 shrink-0 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';

export function ChatWindowPage() {
  const gameId = useRouteParam('_id');
  const signedIn = useTracker(() => Meteor.user() != null);
  const signingIn = useTracker(() => Meteor.loggingIn());
  const namesLoading = useSubscribe(signedIn ? 'userNames' : undefined);

  return (
    // `chat-window` is what tailwind.css drops the scrollbar's gutter by.
    <main className="chat-window flex h-dvh flex-col bg-navy p-3">
      <UserNamesReady.Provider value={!namesLoading()}>
        {signedIn && gameId ? (
          <GameChat key={gameId} gameId={gameId} />
        ) : (
          !signingIn && <Notice>Sign in to read this chat.</Notice>
        )}
      </UserNamesReady.Provider>
      <Modal />
    </main>
  );
}

function GameChat({ gameId }: { gameId: string }) {
  const feed = useGameFeed(gameId);
  if (feed === 'loading') return null;
  if (feed !== 'found') return <Notice>This game no longer exists.</Notice>;
  return <OpenChat gameId={gameId} />;
}

function OpenChat({ gameId }: { gameId: string }) {
  const room = useChatRoom();
  const name = useTracker(() => Games.findOne(gameId, { fields: { name: 1 } })?.name, [gameId]);
  const putBack = useBeChatWindow(gameId);
  const leave = useCloseWindow(paths.board(gameId));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.title;
    document.title = name ? `Chat · ${name}` : 'Chat';
    return () => {
      document.title = before;
    };
  }, [name]);

  useEffect(() => {
    // No field once the chat has closed for good, after the game's end.
    box.current?.querySelector<HTMLInputElement>('input[name="message"]')?.focus();
  }, []);

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col">
      <div className="mb-3 flex items-center">
        <h1 className="m-0 mr-auto text-base">Chat</h1>
        <SystemLinesButton />
        <button
          type="button"
          className={PUT_BACK}
          aria-label="Put the chat back in the game"
          title="Put the chat back in the game"
          onClick={() => {
            putBack();
            leave();
          }}
        >
          <PopIn size={18} />
        </button>
      </div>
      <ChatBox room={room} fill />
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  const leave = useCloseWindow(paths.gameList());
  return (
    <div className="m-auto text-center">
      <p className="mt-0 mb-4 text-base">{children}</p>
      <button type="button" className={GHOST} onClick={leave}>
        Close
      </button>
    </div>
  );
}

// A browser closes only a window that a page opened. Somebody who typed the address in a tab
// goes to `elsewhere` instead.
function useCloseWindow(elsewhere: string) {
  const navigate = useNavigate();
  return () => {
    window.close();
    if (!window.closed) navigate(elsewhere);
  };
}
