// `/admin/games`: the games manager — the list on the left, the selected game on the right, or
// over the whole screen of a phone.
// The selection is the `game` search parameter, so a reload or a shared link keeps it.
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { useMediaQuery } from '../../helper/useMediaQuery.ts';
import { AdminGames } from '../admin/AdminGames.ts';
import { AdminGameDetail } from '../admin/AdminGameDetail.tsx';
import { AdminGameList } from '../admin/AdminGameList.tsx';
import { DetailPanel } from '../admin/DetailPanel.tsx';
import { useSelection } from '../admin/useSelection.ts';
import { Panel } from '../layout/Panel.tsx';

export function AdminGamesPage() {
  const gamesLoading = useSubscribe('adminGames');
  // Presence for the players: who is online is what says whether a game is abandoned.
  const usersLoading = useSubscribe('adminUsers');
  const phone = !useMediaQuery('(width >= 48rem)');
  const { selectedId, select, clear } = useSelection('game', phone);
  const selected = useTracker(
    () => (selectedId ? AdminGames.findOne(selectedId) : undefined),
    [selectedId]
  );
  const loading = gamesLoading() || usersLoading();

  return (
    <div className="cols">
      <Panel>
        <AdminGameList loading={loading} selectedId={selectedId} onSelect={select} />
      </Panel>
      <DetailPanel
        phone={phone}
        title="Games"
        kind="game"
        selectedId={selectedId}
        loading={loading}
        onClose={clear}
      >
        {selected && !loading ? (
          // A fresh panel for each game, so nothing of one shows on another.
          <AdminGameDetail key={selected._id} game={selected} onDeleted={clear} />
        ) : null}
      </DetailPanel>
    </div>
  );
}
