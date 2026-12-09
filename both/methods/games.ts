import './config.ts';
import { createMethod } from 'meteor/jam:method';
import { BoardBox } from '../board_box.ts';
import { CardLogic, startTimerIfLastOwingAsync } from '../cardlogic.ts';
import { isRoundSeconds } from '../clock.ts';
import { gameNameProblem } from '../gameName.ts';
import { GameLogic } from '../gamelogic.ts';
import { GameState } from '../gamestate.ts';
import { getUsername } from '../permissions.ts';
import type { Doc } from '../schemas/infer.ts';
import { checkArgsWith, schemas } from '../schemas/methods.ts';
import { Cards } from '../../collections/cards.ts';
import { Chat } from '../../collections/chat.ts';
import { Decks } from '../../collections/deck.ts';
import { Games, type Game } from '../../collections/games.ts';
import { Players, type Player } from '../../collections/players.ts';

// The lobby and lifecycle surface: making a game, sitting down at one, leaving it,
// cancelling it, choosing its board and its options, starting it, and the two halves of a
// respawn.
//
// All nine take the app-wide `serverOnly: true` from ./config.ts — no stub is registered
// and no body runs in the browser. They live under `both/` anyway so the view modules can
// import the functions instead of naming a method by string; the whole gain of jam:method
// is that a typo is a build error rather than a 404 at click time.
//
// That import direction is also why nothing here may reach into `server/`: Meteor leaves it
// out of the client bundle, so the specifier would have no target.

// The seating half of `joinGame`, lifted out so `createGame` can finish the job itself.
// It used to end with a nested `Meteor.callAsync` of `joinGame`, which still works on the
// server (a nested call inherits `userId`), but a method calling a method is one more
// thing every reader and the test harness has to model. A plain function is not.
//
// `user` is whatever `Meteor.userAsync()` resolved to at the call site, and both callers
// are `open: false` methods, so the package's logged-in check has already run and null is
// unreachable. The assertions below record the TypeError a null user throws today; a guard
// would turn it into a silent no-op.
export async function joinGameAsync(gameId: string, user: Meteor.User | null) {
  const game = await Games.findOneAsync(gameId);
  if (!game) throw new Meteor.Error(404, 'Game id not found!');

  const author = getUsername(user!);
  let playerId;
  if (!(await Players.findOneAsync({ gameId, userId: user!._id }))) {
    // A seat taken after the start has no start point and no robotId, and the deck was
    // already sized for the seats the game started with — see `deckSize` in
    // collections/games.ts.
    if (game.started) throw new Meteor.Error(403, 'Game already started.');
    if ((await Players.find({ gameId }).countAsync()) >= game.max_player) {
      throw new Meteor.Error(403, 'Game is full.');
    }
    // The dev-test board is meant for exercising death and elimination flows quickly,
    // so seat players with two lives instead of the standard three: one respawn, then out.
    const startingLives = game.boardName === 'dev_test' ? 2 : 3;
    playerId = await Players.insertAsync({
      gameId,
      userId: user!._id,
      name: author,
      lives: startingLives,
      damage: 0,
      visited_checkpoints: 0,
      needsRespawn: false,
      powerState: GameLogic.ON,
      optionalInstantPowerDown: false,
      position: { x: -1, y: -1 },
      chosenCardsCnt: 0,
      optionCards: {},
      cards: Array.from({ length: GameLogic.CARD_SLOTS }, () => CardLogic.EMPTY),
      // Seeded, not left absent: a player is written back as a whole document a dozen
      // times a turn, and the schema requires the key. See collections/players.ts.
      ablativeCoat: null,
    });
    await Cards.insertAsync({
      gameId,
      playerId,
      userId: user!._id,
      chosenCards: Array.from({ length: GameLogic.CARD_SLOTS }, () => CardLogic.EMPTY),
      handCards: [],
    });
  }
  await game.chatAsync(`${author} joined the game`, gameId);
  return true;
}

export const createGame = createMethod({
  name: 'createGame',
  // A deliberate click, so a low ceiling costs a real player nothing.
  rateLimit: { limit: 3, interval: 10000 },
  validate: checkArgsWith(schemas.createGame),
  async run(postAttributes: Doc<typeof schemas.createGame>) {
    // `open: false` from ./config.ts, so the package's logged-in check has already run and
    // this cannot resolve to null — the `!` records the TypeError a missing user throws.
    const user = (await Meteor.userAsync())!;

    // The schema says `String`, which accepts the empty one; v1 of the schemas uses plain
    // types only, so the name's own rule stays here, shared with the forms.
    const problem = gameNameProblem(postAttributes.name);
    if (problem) throw new Meteor.Error(400, problem);
    const author = getUsername(user);

    // Every game opens on `default`; the owner picks another board from board select. The
    // name used to double as a board lookup, which was the only way onto a dev board.
    const board = BoardBox.getBoard('default');
    const game = {
      name: postAttributes.name.trim(),
      userId: user._id,
      author,
      submitted: new Date().getTime(),
      started: false,
      gamePhase: GameState.PHASE.IDLE,
      playPhase: GameState.PLAY_PHASE.IDLE,
      respawnPhase: GameState.RESPAWN_PHASE.CHOOSE_POSITION,
      playPhaseCount: 0,
      programRound: 0,
      boardName: board.name,
      min_player: board.min_player,
      max_player: board.max_player,
      timedRounds: false,
      roundSeconds: 30,
      waitingForRespawn: [],
      announce: false,
      cardsToPlay: [],
      // The compare-and-set counter every turn-chain write claims through, and when the
      // last claim landed. See `advanceAsync` in collections/games.ts.
      step: 0,
      lastStepAt: null,
      // The turn writes these six as null long before it writes a value, so they are
      // required keys that may be null rather than keys that may also be missing.
      timerStartedAt: null,
      respawnPlayerId: null,
      respawnUserId: null,
      respawnClockAt: null,
      selectOptions: null,
      announceCard: null,
    };
    const gameId = await Games.insertAsync(game);

    await Chat.insertAsync({
      gameId,
      message: 'Game created',
      submitted: new Date().getTime(),
    });
    await joinGameAsync(gameId, user);

    return gameId;
  },
});

export const joinGame = createMethod({
  name: 'joinGame',
  // A deliberate click too, one step looser than createGame.
  rateLimit: { limit: 5, interval: 10000 },
  validate: checkArgsWith(schemas.joinGame),
  async run({ gameId }: Doc<typeof schemas.joinGame>) {
    return await joinGameAsync(gameId, await Meteor.userAsync());
  },
});

export const leaveGame = createMethod({
  name: 'leaveGame',
  validate: checkArgsWith(schemas.leaveGame),
  async run({ gameId }: Doc<typeof schemas.leaveGame>) {
    // Logged in, as in createGame above.
    const user = (await Meteor.userAsync())!;
    const game = await Games.findOneAsync(gameId);
    if (!game) throw new Meteor.Error(404, 'Game id not found!');

    // An onlooker has nothing to leave, and must stop here: the ending after a removal
    // counts the players who are left, and would end a game the caller was never in.
    const leavingPlayer = await Players.findOneAsync({ gameId: game._id, userId: user._id });
    if (!leavingPlayer) return;

    const running = game.started && game.gamePhase !== GameState.PHASE.ENDED;
    if (running && game.gamePhase !== GameState.PHASE.PROGRAM) {
      throw new Meteor.Error(403, 'You can only leave during the program phase');
    }

    const author = getUsername(user);
    console.log(`User ${author} leaving game ${gameId}`);
    await removePlayerAsync(game, leavingPlayer, `${author} left the game`);
  },
});

// Every way a seated player goes ends here, so each leaves the game in the same state. A
// leave never hands out a win: the players who remain play on, down to the last one, who
// still has to win on the board. A started game nobody remains in ends and is removed.
export async function removePlayerAsync(game: Game, player: Player, chatLine: string) {
  const { _id: gameId } = game;
  // Return any held cards to the deck before removing
  if (game.started) {
    const playerCards = await Cards.findOneAsync({ gameId, userId: player.userId });
    if (playerCards) {
      const deck = await Decks.findOneAsync({ gameId });
      if (deck) {
        for (const c of playerCards.handCards) {
          if (c >= 0) deck.cards.push(c);
        }
        for (const c of playerCards.chosenCards) {
          if (c >= 0) deck.cards.push(c);
        }
        await deck.saveAsync();
      }
    }
    // Held option cards go to the discard pile the same way, announced per card.
    // Each discard re-reads the deck doc, so this must stay after the whole-doc
    // deck update above or that write would clobber the discards.
    for (const name of Object.keys(player.optionCards ?? {})) {
      await player.discardOptionCardAsync(name);
    }
  }
  await Cards.removeAsync({ gameId, userId: player.userId });
  await Players.removeAsync({ gameId, userId: player.userId });
  // Before the count: a removal of the last player that runs beside this one then takes it.
  await game.chatAsync(chatLine);
  // A game that is over keeps its winner, whoever leaves it afterwards.
  if (!game.started || game.gamePhase === GameState.PHASE.ENDED) return;
  if ((await Players.find({ gameId }).countAsync()) === 0) {
    console.log('Nobody left in the game.');
    // Ended first: its rows cannot go from under a live phase.
    await endAfterLeaveAsync(gameId);
    await game.removeWithChildrenAsync();
    return;
  }
  // Re-read for the phase and `step` of now: the claims below are conditional on them, and
  // the turn can have moved on, or a removal beside this one taken the game, since `game`.
  const live = await Games.findOneAsync(gameId);
  // Past PROGRAM the turn has its driver: a claim here would deal in the middle of it.
  if (live?.gamePhase !== GameState.PHASE.PROGRAM) return;
  // The leaver was one of the players the others were waiting on, so the same call their
  // submit would have made has to be made here — nothing else will make it.
  if ((await startTimerIfLastOwingAsync(live)) > 0) return;
  // Nobody left to hear from. Drive the turn on exactly as the last submit would, but
  // without awaiting it: the rest of the turn is half a minute of animation and this
  // method answers the browser of the player walking out.
  if (await live.advanceAsync({ $set: { timer: -1, timerStartedAt: null } })) {
    void GameState.nextGamePhaseAsync(gameId).catch((err) =>
      console.error(`could not drive game ${gameId} on after a leave`, err)
    );
  }
}

// The ending of a game everyone left, under the claim like every other: a plain update left
// `step` alone, so a submit driving the turn into PLAY could write the game back to a live
// phase. Re-read on each try for a current `step`, three tries as the admin's end has.
const END_TRIES = 3;
async function endAfterLeaveAsync(gameId: string) {
  for (let tries = 0; tries < END_TRIES; tries++) {
    const live = await Games.findOneAsync(gameId);
    if (!live || live.gamePhase === GameState.PHASE.ENDED) return;
    if (await live.endAsync()) return;
  }
  throw new Meteor.Error(409, 'The game moved while it was being ended. Try again.');
}

// The owner's counterpart to leaveGame: the whole game goes, rows and all. It replaces a
// client-side `Games.remove(id)` that landed through the app's only `allow` rule and took
// the game document alone, leaving its players, cards, deck and chat behind as orphans.
// That rule is gone with it, so nothing writes to a collection from the browser now.
export const cancelGame = createMethod({
  name: 'cancelGame',
  validate: checkArgsWith(schemas.cancelGame),
  async run({ gameId }: Doc<typeof schemas.cancelGame>) {
    // Logged in, as in createGame above.
    const user = (await Meteor.userAsync())!;
    const game = await Games.findOneAsync(gameId);
    if (!game) throw new Meteor.Error(404, 'Game id not found!');

    if (game.userId !== user._id) {
      throw new Meteor.Error(403, 'Only the owner can cancel this game');
    }
    // Narrower than the allow rule was, and unreachable from the UI: the lobby and
    // board-select pages both send a started game to its board before they render, so the
    // Cancel button is only ever on screen for one that has not started. `leaveGame` is
    // the way out of a started game.
    if (game.started) {
      throw new Meteor.Error(409, 'A started game cannot be cancelled');
    }

    console.log(`User ${getUsername(user)} cancelling game ${gameId}`);
    await game.removeWithChildrenAsync();
  },
});

export const selectBoard = createMethod({
  name: 'selectBoard',
  validate: checkArgsWith(schemas.selectBoard),
  async run({ boardName, gameId }: Doc<typeof schemas.selectBoard>) {
    // Logged in, as in createGame above.
    const user = (await Meteor.userAsync())!;
    const game = await Games.findOneAsync(gameId);
    if (!game) throw new Meteor.Error(404, 'Game id not found!');

    if (game.userId !== user._id) {
      throw new Meteor.Error(403, 'Only the owner can change the board.');
    }
    if (game.started) throw new Meteor.Error(409, 'Game already started.');

    // Unknown, hidden and (outside development) dev boards all read the same to a client.
    if (!BoardBox.isSelectable(boardName)) {
      throw new Meteor.Error(404, `Board ${boardName} not found!`);
    }

    const { min_player: min, max_player: max } = BoardBox.getBoard(boardName);
    // A maximum only: a game under the minimum is just a lobby still filling up. Both
    // numbers are in the message because the owner's fix is to get people to leave.
    const seated = await Players.find({ gameId }).countAsync();
    if (seated > max) {
      throw new Meteor.Error(403, `${seated} players are seated; that board seats ${max}.`);
    }
    await Games.updateAsync(game._id, {
      $set: { boardName, min_player: min, max_player: max },
    });

    const author = getUsername(user);
    await game.chatAsync(`${author} selected board ${boardName}`, `for game${gameId}`);
  },
});

// The same lifetime as the board: the owner's to change until the start. A plain write, not
// a claim — nothing drives an unstarted game.
export const setTimedRounds = createMethod({
  name: 'setTimedRounds',
  validate: checkArgsWith(schemas.setTimedRounds),
  async run({ gameId, timedRounds, roundSeconds }: Doc<typeof schemas.setTimedRounds>) {
    // Logged in, as in createGame above.
    const user = (await Meteor.userAsync())!;
    const game = await Games.findOneAsync(gameId);
    if (!game) throw new Meteor.Error(404, 'Game id not found!');

    if (game.userId !== user._id) {
      throw new Meteor.Error(403, 'Only the owner can change the game options.');
    }
    if (game.started) throw new Meteor.Error(409, 'Game already started.');
    if (!isRoundSeconds(roundSeconds)) {
      throw new Meteor.Error(400, 'Rounds must be 30, 60 or 90 seconds.');
    }
    // A double click or a stale tab: nothing changes, so nothing is written or announced.
    if (game.timedRounds === timedRounds && game.roundSeconds === roundSeconds) return;

    await Games.updateAsync(game._id, { $set: { timedRounds, roundSeconds } });
    // Only what a player can see: a length picked while the option is off shows nowhere.
    const author = getUsername(user);
    if (timedRounds) {
      await game.chatAsync(`${author} chose ${roundSeconds}-second rounds`);
    } else if (game.timedRounds) {
      await game.chatAsync(`${author} turned timed rounds off`);
    }
  },
});

export const startGame = createMethod({
  name: 'startGame',
  validate: checkArgsWith(schemas.startGame),
  async run({ gameId }: Doc<typeof schemas.startGame>) {
    // Logged in, as in createGame above.
    const user = (await Meteor.userAsync())!;
    const game = await Games.findOneAsync(gameId);
    if (!game) throw new Meteor.Error(404, 'Game id not found!');

    if (game.userId !== user._id) {
      throw new Meteor.Error(403, 'Only the owner can start the game.');
    }
    // A second start would put every robot of a running game back on its start point.
    if (game.started) throw new Meteor.Error(409, 'Game already started.');
    // A board the catalog lost: the lobby shows the pit, and the owner picks another.
    if (!BoardBox.hasBoard(game.boardName)) {
      throw new Meteor.Error(409, 'Board not available');
    }

    const players = await Players.find({ gameId }).fetchAsync();
    if (players.length < Math.max(1, game.min_player)) {
      throw new Meteor.Error(403, 'Not enough players.');
    }
    if (players.length > game.max_player) {
      throw new Meteor.Error(403, 'Too many players.');
    }
    // The board's own limit is above; this is the deck's, and it holds whatever a board
    // declares — no deck covers more than 12 players.
    if (players.length > CardLogic.MAX_PLAYERS) {
      throw new Meteor.Error(403, 'Too many players for a deck.');
    }

    // NOTE: `for...in` on purpose — `i` is a string index, and robotId is persisted as
    // that string. Switching to a numeric index would mix types across existing docs.
    for (const i in players) {
      const start = game.board().startpoints[i];
      const player = players[i];
      player.position.x = start.x;
      player.position.y = start.y;
      player.direction = start.direction;
      player.robotId = i;
      player.start = start;
      await player.saveAsync();
    }
    await game.chatAsync(
      game.timedRounds ? `Game started — ${game.roundSeconds}-second rounds` : 'Game started'
    );
    await GameState.nextGamePhaseAsync(gameId);
  },
});

// The pickers show only to the player whose robot is reentering, only while its options are
// on the table, and only what is on offer. A call can come from the browser console as well,
// so the server checks all three, and returns what is on offer.
function respawnOptionsFor(game: Game, player: Player, respawnPhase: string, nothing: string) {
  if (
    game.gamePhase !== GameState.PHASE.RESPAWN ||
    game.respawnPhase !== respawnPhase ||
    game.selectOptions == null
  ) {
    throw new Meteor.Error(409, nothing);
  }
  if (game.respawnPlayerId !== player._id) {
    throw new Meteor.Error(403, 'It is not your robot that is reentering.');
  }
  return game.selectOptions;
}

export const selectRespawnPosition = createMethod({
  name: 'selectRespawnPosition',
  validate: checkArgsWith(schemas.selectRespawnPosition),
  async run({ gameId, x, y }: Doc<typeof schemas.selectRespawnPosition>) {
    const game = await Games.findOneAsync(gameId);
    // Logged in, as in createGame above, so there is a user id to query on.
    const player = await Players.findOneAsync({ gameId, userId: Meteor.userId()! });
    if (!game || !player) throw new Meteor.Error(404, `Game/Player not found! ${gameId}`);
    const options = respawnOptionsFor(
      game,
      player,
      GameState.RESPAWN_PHASE.CHOOSE_POSITION,
      'No position to choose right now.'
    );
    if (!options.some((option) => option.x === x && option.y === y)) {
      throw new Meteor.Error(400, 'That square is not on offer.');
    }

    // One answer per choice, and the clock's timeout gives the same one when the player
    // does not: a second send, or a send that lost to the clock, says nothing and stops.
    await GameState.respawnAtAsync(game, player, x, y, () =>
      player.chatAsync('chose position', `(${x},${y})`)
    );
  },
});

export const selectRespawnDirection = createMethod({
  name: 'selectRespawnDirection',
  validate: checkArgsWith(schemas.selectRespawnDirection),
  async run({ gameId, direction }: Doc<typeof schemas.selectRespawnDirection>) {
    const game = await Games.findOneAsync(gameId);
    // Logged in, as in createGame above, so there is a user id to query on.
    const player = await Players.findOneAsync({ gameId, userId: Meteor.userId()! });
    if (!game || !player) throw new Meteor.Error(404, `Game/Player not found! ${gameId}`);
    const options = respawnOptionsFor(
      game,
      player,
      GameState.RESPAWN_PHASE.CHOOSE_DIRECTION,
      'No direction to choose right now.'
    );
    if (!options.some((option) => option.dir === direction)) {
      throw new Meteor.Error(400, 'That direction is not on offer.');
    }

    // One answer per choice, as above.
    await GameState.faceAsync(game, player, direction, () =>
      player.chatAsync('reentered the race', direction)
    );
  },
});
