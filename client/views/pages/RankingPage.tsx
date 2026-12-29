// `/ranking`: the two highscore lists, with the site's stats beside them.
// The `highscores` subscription was the route's; it is this page's now.
import { useSubscribe } from 'meteor/react-meteor-data';
import { Panel } from '../layout/Panel.tsx';
import { Ranking } from '../ranking/Ranking.tsx';
import { StatsCard } from '../ranking/StatsCard.tsx';

export function RankingPage() {
  useSubscribe('highscores');

  return (
    <div className="cols">
      <Panel>
        <Ranking />
      </Panel>
      <div className="stack right-panel">
        <Panel>
          <StatsCard />
        </Panel>
      </div>
    </div>
  );
}
