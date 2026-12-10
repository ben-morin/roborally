// Who has taken a seat, and how many the board wants. Replaces the `players` template. The
// owner gets an X on every other seat, to remove that player.
import { useFind, useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { GameState } from '../../../both/gamestate.ts';
import { Games } from '../../../collections/games.ts';
import { Players } from '../../../collections/players.ts';
import { dismissPrompt, dismissState } from '../../lib/dismiss.ts';
import { useRouteParam } from '../useRouteParam.ts';
import { UserName } from '../users/UserName.tsx';
import { DismissButton, dismissAsync } from './DismissButton.tsx';

export function PlayerList() {
  const gameId = useRouteParam('_id');
  const gamesLoading = useSubscribe('games')();
  const playersLoading = useSubscribe(gameId ? 'players' : undefined, gameId)();
  // Unfiltered on purpose, as the helper this replaces was: the `players` publication sends
  // one game's seats, so the local collection is that game's.
  const players = useFind(() => Players.find());
  const game = useTracker(() => (gameId ? Games.findOne(gameId) : undefined), [gameId]);
  const userId = useTracker(() => Meteor.userId());

  // The route used to hold the whole page on a `loading` template until the subscriptions
  // landed; the panel says nothing rather than saying something wrong.
  if (gamesLoading || playersLoading) return null;

  // Both bounds, because both are refused: the maximum is what a board change can break.
  const range = game && `${game.min_player} to ${game.max_player} players to start the game`;
  const living = players.filter((player) => player.lives > 0).length;

  return (
    <>
      <h3 className="mt-0 text-2xl">Players</h3>
      <hr className="star-well mt-3 mb-7" />
      {players.length > 0 ? (
        <ol className="list-none space-y-2 p-0">
          {players.map((player, index) => {
            const dismiss = game
              ? dismissState({
                  owner: game.userId === userId,
                  own: player.userId === userId,
                  lives: player.lives,
                  started: game.started,
                  ended: game.gamePhase === GameState.PHASE.ENDED,
                  programming: game.gamePhase === GameState.PHASE.PROGRAM,
                })
              : 'hidden';
            return (
              <li
                key={player._id}
                className="flex items-center gap-3 rounded-control bg-raised px-3 py-2 text-base"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-muted">
                  {index + 1}
                </span>
                <UserName userId={player.userId} name={player.name} />
                {game && dismiss !== 'hidden' && (
                  <DismissButton
                    className="ml-auto"
                    userId={player.userId}
                    name={player.name}
                    off={dismiss === 'off'}
                    onDismiss={(name) =>
                      dismissAsync(
                        game._id,
                        player.userId,
                        dismissPrompt(name, game.started, living)
                      )
                    }
                  />
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-base text-muted">nobody joined yet :-(</p>
      )}
      <p className="mt-3 text-sm text-muted">{range}</p>
    </>
  );
}
