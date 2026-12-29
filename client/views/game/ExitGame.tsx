// The button that leaves the game or closes its board, at the end of the board page's right
// column. A player with a robot in the race forfeits by leaving; anyone else just goes.
import type { Mongo } from 'meteor/mongo';
import { useNavigate } from 'react-router';
import { useTracker } from 'meteor/react-meteor-data';
import { GameState } from '../../../both/gamestate.ts';
import { leaveGame } from '../../../both/methods/games.ts';
import { Games } from '../../../collections/games.ts';
import { Players } from '../../../collections/players.ts';
import type { PlayerDoc } from '../../../collections/players.ts';
import { modalAlert, modalConfirm } from '../../helper/modalDialogs.ts';
import { paths } from '../routes.ts';
import { useRouteParam } from '../useRouteParam.ts';

// Navy of its own: on the board page it stands on the teal ground, in no panel. A phone's
// panels run edge to edge, so there the row carries the navy across.
const ROW = 'shrink-0 pb-1 text-center max-md:bg-navy max-md:py-3';
const GHOST =
  'inline-flex h-10 max-md:h-11 cursor-pointer items-center justify-center rounded-control border border-white/22 bg-navy px-4 text-sm font-semibold text-white hover:border-white/40 hover:bg-[color-mix(in_srgb,var(--color-navy)_90%,white)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:text-white/45 disabled:hover:border-white/22 disabled:hover:bg-navy';

export function ExitGame() {
  const gameId = useRouteParam('_id');
  const navigate = useNavigate();
  const game = useTracker(() => (gameId ? Games.findOne(gameId) : undefined), [gameId]);
  const userId = useTracker(() => Meteor.userId());
  // The lives of the reader's robot in this game, or null for a reader holding none.
  const seatLives = useTracker(() => {
    // `{robotId: {$ne: null}}` is Mongo's "neither null nor missing" — a seat taken before
    // the game started has no robot yet. The assertion records that PlayerDoc types
    // `robotId` as an optional string, so the selector type has no way to accept the null.
    const seat = { gameId, userId, robotId: { $ne: null } } as unknown as Mongo.Selector<PlayerDoc>;
    return Players.findOne(seat)?.lives ?? null;
  }, [gameId, userId]);

  if (!game) return null;

  // A player out of lives has played and lost: `leaveGame` refuses them in every phase, so
  // closing is all that is left, as for an onlooker.
  const racing = seatLives !== null && seatLives > 0 && game.gamePhase !== GameState.PHASE.ENDED;
  const held = racing && game.started && game.gamePhase !== GameState.PHASE.PROGRAM;

  async function onExit(id: string) {
    if (racing) {
      const sure = await modalConfirm(
        'If you leave, you will forfeit the game, are you sure you want to give up?'
      );
      if (!sure) return;
      try {
        await leaveGame({ gameId: id });
      } catch (error) {
        // A method's failure reaches the client as a Meteor.Error, which carries the reason.
        modalAlert((error as Meteor.Error).reason);
      }
    }
    navigate(paths.gameList());
  }

  return (
    <div className={ROW}>
      <button
        type="button"
        className={GHOST}
        disabled={held}
        title={held ? 'You can only leave during the program phase' : undefined}
        onClick={() => onExit(game._id)}
      >
        {racing ? 'Leave game' : 'Close game'}
      </button>
    </div>
  );
}
