// `/board/:_id`: the board on the left; the owner's join requests and the card panel on the
// right; the game's chat behind a button in the window's corner. The subscriptions were the
// route's and are this page's now; `joinRequests` feeds the owner's strip and an onlooker's box on the card panel.
// Subscribing to `players` is also what tells the server somebody is waiting on this game —
// see server/publications.ts.
import { useSubscribe } from 'meteor/react-meteor-data';
import { useTellChatWindow } from '../../helper/chatWindow.ts';
import { trackFooter } from '../../helper/trackFooter.ts';
import { useMediaQuery } from '../../helper/useMediaQuery.ts';
import { Board } from '../board/Board.tsx';
import { CardPanel } from '../cards/CardPanel.tsx';
import { ChatDock } from '../chat/ChatDock.tsx';
import { RedirectUnderChat } from '../chat/RedirectUnderChat.tsx';
import { ExitGame } from '../game/ExitGame.tsx';
import { JoinRequests } from '../game/JoinRequests.tsx';
import { useGameFeed } from '../game/useGameFeed.ts';
import { Panel } from '../layout/Panel.tsx';
import { paths } from '../routes.ts';
import { useRouteParam } from '../useRouteParam.ts';
import { NotFoundPage } from './NotFoundPage.tsx';

export function BoardPage() {
  const gameId = useRouteParam('_id');
  const feed = useGameFeed(gameId);
  useTellChatWindow(gameId);
  // The stylesheet's own breakpoint: under it, the page is a phone's one column.
  const wide = useMediaQuery('(width >= 48rem)');
  const playersLoading = useSubscribe(gameId ? 'players' : undefined, gameId)();
  useSubscribe(gameId ? 'cards' : undefined, gameId);
  const requestsLoading = useSubscribe(gameId ? 'joinRequests' : undefined, gameId)();

  if (feed === 'missing') return <NotFoundPage />;
  // A game everyone left is removed under whoever still watches it. No dialog, unlike the
  // lobby's: the last player's own leave removes the game under them too.
  if (feed === 'gone') return <RedirectUnderChat to={paths.gameList()} />;

  return (
    <div ref={trackFooter} className="board-page">
      <Panel tight>
        <Board />
      </Panel>
      {/* `right-panel` is contract: the browser journey reads the phase heading under it. */}
      <div className="right-panel">
        {/* A panel of its own above the cards, and nothing at all while nobody waits. */}
        <JoinRequests />
        {/* The way out scrolls with the other robots. */}
        <CardPanel seatsLoaded={!playersLoading && !requestsLoading}>
          <ExitGame />
        </CardPanel>
      </div>
      {/* Keyed, so that one game's read lines never count for another's. */}
      <ChatDock key={gameId} phone={!wide} />
    </div>
  );
}
