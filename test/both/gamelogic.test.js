import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetFakeCollections } from '../setup.js';
import { insertGame, insertPlayer, insertCards, insertDeck } from '../helpers/fixtures.js';
import { GameLogic } from '../../both/gamelogic.ts';
import { Board } from '../../both/board.ts';
import { Tile } from '../../both/tile.ts';
import { BoardBox } from '../../both/board_box.ts';
import { Games } from '../../collections/games.ts';
import { newTally, Players } from '../../collections/players.ts';
import { Cards } from '../../collections/cards.ts';
import { Decks } from '../../collections/deck.ts';
import { Chat } from '../../collections/chat.ts';

// GameLogic always reaches the board through `player.boardAsync() -> game.board() ->
// BoardBox.getBoard(boardName)`. Stubbing BoardBox.getBoard lets every test build an
// exact, minimal board with `new Board(...)` + direct tile mutation, independent of
// the real catalog — mocking the thin collection touchpoints is the seam for
// exercising GameLogic.
function stubBoard(width = 6, height = 6) {
  const board = new Board('gamelogic-test', 1, 8, width, height);
  vi.spyOn(BoardBox, 'getBoard').mockReturnValue(board);
  return board;
}

// 8-player-deck card ids for the seven card types (see cardlogic_pure.test.js).
const CARD = {
  U_TURN: 0,
  TURN_RIGHT: 6,
  TURN_LEFT: 24,
  STEP_BACKWARD: 42,
  STEP_FORWARD: 48,
  STEP_FORWARD_2: 66,
  STEP_FORWARD_3: 78,
};

beforeEach(() => resetFakeCollections());
afterEach(() => vi.restoreAllMocks());

describe('playCard: turning (position 0 — no movement)', () => {
  it('rotates in place and persists, without moving', async () => {
    stubBoard();
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.UP,
      position: { x: 2, y: 2 },
    });

    await GameLogic.playCard(player, CARD.U_TURN);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.direction).toBe(GameLogic.DOWN); // UP + 180
    expect(doc.position).toEqual({ x: 2, y: 2 });
  });

  it('turn-right/turn-left rotate by +-90 degrees', async () => {
    stubBoard();
    const game = await insertGame();
    const right = await insertPlayer(game._id, { direction: GameLogic.UP });
    const left = await insertPlayer(game._id, { direction: GameLogic.UP });

    await GameLogic.playCard(right, CARD.TURN_RIGHT);
    await GameLogic.playCard(left, CARD.TURN_LEFT);

    expect((await Players.findOneAsync(right._id)).direction).toBe(GameLogic.RIGHT);
    expect((await Players.findOneAsync(left._id)).direction).toBe(GameLogic.LEFT);
  });

  it('does nothing for a player who needs to respawn', async () => {
    stubBoard();
    const game = await insertGame();
    const player = await insertPlayer(game._id, { needsRespawn: true, direction: GameLogic.UP });

    await GameLogic.playCard(player, CARD.U_TURN);

    expect((await Players.findOneAsync(player._id)).direction).toBe(GameLogic.UP); // unchanged
  });
});

describe('playCard: straight-line movement', () => {
  it('moves forward by the number of steps on the card', async () => {
    stubBoard();
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 1, y: 1 },
    });

    await GameLogic.playCard(player, CARD.STEP_FORWARD_2);

    expect((await Players.findOneAsync(player._id)).position).toEqual({ x: 3, y: 1 });
  });

  it('step-backward moves opposite the facing direction without rotating', async () => {
    stubBoard();
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 3, y: 1 },
    });

    await GameLogic.playCard(player, CARD.STEP_BACKWARD);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.position).toEqual({ x: 2, y: 1 });
    expect(doc.direction).toBe(GameLogic.RIGHT);
  });

  it('a wall stops movement dead — no partial step, no DB write', async () => {
    const board = stubBoard();
    board.getTile(1, 1).addWall(GameLogic.RIGHT);
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 1, y: 1 },
    });

    await GameLogic.playCard(player, CARD.STEP_FORWARD);

    expect((await Players.findOneAsync(player._id)).position).toEqual({ x: 1, y: 1 });
  });
});

describe('playCard: pushing', () => {
  it('pushes a robot ahead of it by the same step', async () => {
    stubBoard();
    const game = await insertGame();
    const mover = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 1, y: 1 },
    });
    const pushed = await insertPlayer(game._id, {
      direction: GameLogic.UP,
      position: { x: 2, y: 1 },
    });

    await GameLogic.playCard(mover, CARD.STEP_FORWARD);

    expect((await Players.findOneAsync(mover._id)).position).toEqual({ x: 2, y: 1 });
    expect((await Players.findOneAsync(pushed._id)).position).toEqual({ x: 3, y: 1 });
  });

  it('a blocked pushed robot blocks the pusher too (the whole chain fails together)', async () => {
    const board = stubBoard();
    board.getTile(2, 1).addWall(GameLogic.RIGHT); // pushed robot can't continue right
    const game = await insertGame();
    const mover = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 1, y: 1 },
    });
    const pushed = await insertPlayer(game._id, {
      direction: GameLogic.UP,
      position: { x: 2, y: 1 },
    });

    await GameLogic.playCard(mover, CARD.STEP_FORWARD);

    expect((await Players.findOneAsync(mover._id)).position).toEqual({ x: 1, y: 1 });
    expect((await Players.findOneAsync(pushed._id)).position).toEqual({ x: 2, y: 1 });
  });

  it('ramming_gear damages the pushed robot as it is pushed', async () => {
    stubBoard();
    const game = await insertGame();
    const mover = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 1, y: 1 },
      optionCards: { ramming_gear: true },
    });
    const pushed = await insertPlayer(game._id, {
      direction: GameLogic.UP,
      position: { x: 2, y: 1 },
      damage: 0,
    });

    await GameLogic.playCard(mover, CARD.STEP_FORWARD);

    expect((await Players.findOneAsync(pushed._id)).damage).toBe(1);
  });
});

// removePlayerWithDelay parks a destroyed robot one row under the board (y = board.height)
// with needsRespawn set, and only a respawn clears the flag — an eliminated robot keeps it
// for the rest of the game. isPlayerOnTile skips flagged robots and a robot laser walks only
// on-board tiles, so a parked robot is never pushed, never blocks, and is never shot. The
// board draws that row as the scrapyard; these two tests pin that it stays out of play.
describe('a parked robot is not in play', () => {
  it('stepping onto the parking row pushes nobody there and the mover falls', async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    const game = await insertGame();
    const parked = await insertPlayer(game._id, {
      position: { x: 2, y: board.height },
      lives: 0,
      needsRespawn: true,
    });
    const mover = await insertPlayer(game._id, {
      direction: GameLogic.DOWN,
      position: { x: 2, y: board.height - 1 },
      lives: 3,
    });
    await insertCards(mover._id, game._id, { handCards: [11, 12] });
    await insertDeck(game._id, { cards: [1, 2, 3] });

    const cardPromise = GameLogic.playCard(mover, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000); // clears the 1s removePlayerWithDelay pause
    await cardPromise;

    expect((await Players.findOneAsync(parked._id)).position).toEqual({ x: 2, y: board.height });
    const fallen = await Players.findOneAsync(mover._id);
    expect(fallen.lives).toBe(2);
    expect(fallen.needsRespawn).toBe(true);
    expect(fallen.position).toEqual({ x: board.width - 1, y: board.height });
    vi.useRealTimers();
  });

  it('a robot laser stops at the board edge and never reaches a parked robot', async () => {
    const board = stubBoard();
    const game = await insertGame();
    const shooter = await insertPlayer(game._id, {
      position: { x: 2, y: board.height - 1 },
      direction: GameLogic.DOWN,
    });
    const parked = await insertPlayer(game._id, {
      position: { x: 2, y: board.height },
      lives: 0,
      needsRespawn: true,
      damage: 0,
    });
    void shooter;

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(parked._id)).damage).toBe(0);
  });
});

describe('playCard: falling off the board / into a void', () => {
  // The death path used to read the game, push onto its queue and write the whole
  // document back — silently undoing every field another writer had set since the read,
  // `step` included. The queue append is now a $push and nothing else on the game moves.
  it('queues the dead robot with a $push and leaves the rest of the game document alone', async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    board.getTile(3, 1).type = Tile.VOID;
    const game = await insertGame({ step: 5, announceCard: { cardId: CARD.STEP_FORWARD } });
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 2, y: 1 },
    });
    await insertCards(player._id, game._id, { handCards: [11, 12] });
    await insertDeck(game._id, { cards: [1, 2, 3] });
    const gameWrites = vi.spyOn(Games, 'updateAsync');

    const cardPromise = GameLogic.playCard(player, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000);
    await cardPromise;

    expect(gameWrites.mock.calls).toEqual([
      [game._id, { $push: { waitingForRespawn: player._id } }],
    ]);
    expect(await Games.findOneAsync(game._id)).toMatchObject({
      step: 5,
      announceCard: { cardId: CARD.STEP_FORWARD },
      waitingForRespawn: [player._id],
    });
    vi.useRealTimers();
  });

  it('walking into a void kills the robot: loses a life, parks off-board, returns hand cards to the deck', async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    board.getTile(3, 1).type = Tile.VOID;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 2, y: 1 },
      lives: 3,
      damage: 4,
    });
    await insertCards(player._id, game._id, { handCards: [11, 12] });
    await insertDeck(game._id, { cards: [1, 2, 3] });

    const cardPromise = GameLogic.playCard(player, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000); // clears the 1s removePlayerWithDelay pause
    await cardPromise;

    const doc = await Players.findOneAsync(player._id);
    expect(doc.lives).toBe(2);
    expect(doc.damage).toBe(2); // reset to 2 on death (no superior_archive option)
    expect(doc.needsRespawn).toBe(true);
    expect(doc.position).toEqual({ x: board.width - 1, y: board.height }); // parked, lives > 0
    expect(doc.direction).toBe(GameLogic.UP);

    const gameDoc = await Games.findOneAsync(game._id);
    expect(gameDoc.waitingForRespawn).toContain(player._id);

    const chat = await Chat.find({ gameId: game._id }).fetchAsync();
    expect(chat.some((m) => m.message.includes('died!'))).toBe(true);
    expect(chat.some((m) => m.message.includes('ran out of lives'))).toBe(false);

    const cardsDoc = await Cards.findOneAsync({ playerId: player._id });
    expect(cardsDoc.handCards).toEqual([]);
    const deckDoc = await Decks.findOneAsync({ gameId: game._id });
    expect([...deckDoc.cards].sort((a, b) => a - b)).toEqual([1, 2, 3, 11, 12]);

    vi.useRealTimers();
  });

  it("death sends a robot's only option card to the discard pile, announced in chat", async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    board.getTile(3, 1).type = Tile.VOID;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 2, y: 1 },
      optionCards: { extra_memory: true },
    });
    await insertCards(player._id, game._id, { handCards: [] });
    await insertDeck(game._id, { cards: [] });

    const cardPromise = GameLogic.playCard(player, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000);
    await cardPromise;

    const doc = await Players.findOneAsync(player._id);
    expect(doc.optionCards).toEqual({});
    // Nothing to choose, so nothing owed.
    expect(doc.owesOptionCard).toBeUndefined();
    const deckDoc = await Decks.findOneAsync({ gameId: game._id });
    expect(deckDoc.discardedOptionCards).toEqual(['extra_memory']);
    const messages = (await Chat.find({ gameId: game._id }).fetchAsync()).map((c) => c.message);
    expect(messages).toContain('bot discarded option card Extra Memory');
    vi.useRealTimers();
  });

  // Rules p.10: a destroyed robot loses one option card of the player's choice, and the choice
  // comes when it reenters. A robot out of the game loses them all.
  describe('a robot destroyed with two option cards', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    async function destroy(overrides) {
      const board = stubBoard();
      board.getTile(3, 1).type = Tile.VOID;
      const game = await insertGame();
      const player = await insertPlayer(game._id, {
        direction: GameLogic.RIGHT,
        position: { x: 2, y: 1 },
        ...overrides,
      });
      await insertCards(player._id, game._id);
      await insertDeck(game._id);
      const card = GameLogic.playCard(player, CARD.STEP_FORWARD);
      await vi.advanceTimersByTimeAsync(2000);
      await card;
      const { discardedOptionCards } = await Decks.findOneAsync({ gameId: game._id });
      return { robot: await Players.findOneAsync(player._id), discardedOptionCards };
    }

    it('keeps both and owes one', async () => {
      const optionCards = { extra_memory: true, ramming_gear: true };
      const { robot, discardedOptionCards } = await destroy({ optionCards });

      expect(robot).toMatchObject({ lives: 2, damage: 2, needsRespawn: true });
      expect(robot).toMatchObject({ optionCards, owesOptionCard: true });
      expect(discardedOptionCards).toEqual([]);
    });

    it('loses both and owes none when it has no lives left', async () => {
      const { robot, discardedOptionCards } = await destroy({
        lives: 1,
        optionCards: { extra_memory: true, ramming_gear: true },
      });

      expect(robot).toMatchObject({ lives: 0, optionCards: {} });
      expect(robot.owesOptionCard).toBeUndefined();
      expect(discardedOptionCards).toEqual(['extra_memory', 'ramming_gear']);
    });

    it('has its damage set by superior_archive before the choice', async () => {
      const { robot } = await destroy({
        damage: 5,
        optionCards: { extra_memory: true, superior_archive: true },
      });

      expect(robot).toMatchObject({ damage: 0, owesOptionCard: true });
    });

    it('keeps the wear of its ablative coat', async () => {
      const { robot } = await destroy({
        ablativeCoat: 2,
        optionCards: { extra_memory: true, ablative_coat: true },
      });

      expect(robot).toMatchObject({ ablativeCoat: 2, owesOptionCard: true });
    });
  });

  it('the superior_archive option skips the damage-2 reset on death', async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    board.getTile(3, 1).type = Tile.VOID;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 2, y: 1 },
      optionCards: { superior_archive: true },
    });
    await insertCards(player._id, game._id, { handCards: [] });
    await insertDeck(game._id, { cards: [] });
    void board;

    const cardPromise = GameLogic.playCard(player, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000);
    await cardPromise;

    expect((await Players.findOneAsync(player._id)).damage).toBe(0);
    vi.useRealTimers();
  });

  it('a permanently eliminated robot (0 lives left) parks along the bottom-left instead of the bottom-right', async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    board.getTile(3, 1).type = Tile.VOID;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 2, y: 1 },
      lives: 1, // this death brings lives to 0
    });
    await insertCards(player._id, game._id, { handCards: [] });
    await insertDeck(game._id, { cards: [] });

    const cardPromise = GameLogic.playCard(player, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000);
    await cardPromise;

    const doc = await Players.findOneAsync(player._id);
    expect(doc.lives).toBe(0);
    expect(doc.position).toEqual({ x: 0, y: board.height }); // first eliminated -> column 0
    const gameDoc = await Games.findOneAsync(game._id);
    // out-of-lives players are never queued to respawn
    expect(gameDoc.waitingForRespawn).not.toContain(player._id);

    const messages = (await Chat.find({ gameId: game._id }).fetchAsync()).map((c) => c.message);
    expect(messages).toEqual([
      `${player.name} died! (lives: 0, 20% damaged)`,
      `Player ${player.name} ran out of lives`,
    ]);
  });
});

describe('the waiting line on the parking row', () => {
  const waiting = (game, x, board, extra = {}) =>
    insertPlayer(game._id, {
      position: { x, y: board.height },
      lives: 2,
      needsRespawn: true,
      ...extra,
    });

  it('a second robot waiting to re-enter parks left of the first', async () => {
    vi.useFakeTimers();
    const board = stubBoard();
    board.getTile(3, 1).type = Tile.VOID;
    const game = await insertGame();
    const first = await waiting(game, board.width - 1, board);
    const second = await insertPlayer(game._id, {
      direction: GameLogic.RIGHT,
      position: { x: 2, y: 1 },
      lives: 3,
    });
    await insertCards(second._id, game._id, { handCards: [] });
    await insertDeck(game._id, { cards: [] });

    const cardPromise = GameLogic.playCard(second, CARD.STEP_FORWARD);
    await vi.advanceTimersByTimeAsync(2000);
    await cardPromise;

    expect((await Players.findOneAsync(first._id)).position).toEqual({
      x: board.width - 1,
      y: board.height,
    });
    expect((await Players.findOneAsync(second._id)).position).toEqual({
      x: board.width - 2,
      y: board.height,
    });
    vi.useRealTimers();
  });

  it('re-entering slides the rest of the line right, so the next robot is far right', async () => {
    const board = stubBoard();
    const game = await insertGame();
    const next = await waiting(game, board.width - 1, board);
    const second = await waiting(game, board.width - 2, board);
    const third = await waiting(game, board.width - 3, board);

    await GameLogic.respawnPlayerAtPosAsync(await Players.findOneAsync(next._id), 1, 1);

    expect((await Players.findOneAsync(next._id)).position).toEqual({ x: 1, y: 1 });
    expect((await Players.findOneAsync(second._id)).position).toEqual({
      x: board.width - 1,
      y: board.height,
    });
    expect((await Players.findOneAsync(third._id)).position).toEqual({
      x: board.width - 2,
      y: board.height,
    });
  });

  // A recovery sweep re-runs the respawn step; a packed line must read back unchanged.
  it('re-running the re-entry over a packed line writes nothing', async () => {
    const board = stubBoard();
    const game = await insertGame();
    const next = await waiting(game, board.width - 1, board);
    const second = await waiting(game, board.width - 2, board);
    await GameLogic.respawnPlayerAtPosAsync(await Players.findOneAsync(next._id), 1, 1);
    const writes = vi.spyOn(Players, 'updateAsync');

    await GameLogic.respawnPlayerAtPosAsync(await Players.findOneAsync(next._id), 1, 1);

    expect(writes.mock.calls.map(([{ _id }]) => _id)).toEqual([next._id]);
    expect((await Players.findOneAsync(second._id)).position).toEqual({
      x: board.width - 1,
      y: board.height,
    });
  });
});

describe('executeRollers', () => {
  it('moves a robot one tile in the roller direction and applies its rotate', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.ROLLER;
    board.getTile(1, 1).move = { x: 1, y: 0 };
    board.getTile(1, 1).rotate = 1;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      position: { x: 1, y: 1 },
      direction: GameLogic.UP,
    });

    await GameLogic.executeRollers([await Players.findOneAsync(player._id)]);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.position).toEqual({ x: 2, y: 1 });
    expect(doc.direction).toBe(GameLogic.RIGHT); // rotated +1 from UP
  });

  it('cancels two roller moves that would land on the same tile (both stay put)', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.ROLLER;
    board.getTile(1, 1).move = { x: 1, y: 0 }; // -> (2,1)
    board.getTile(3, 1).type = Tile.ROLLER;
    board.getTile(3, 1).move = { x: -1, y: 0 }; // -> (2,1), same target
    const game = await insertGame();
    const a = await insertPlayer(game._id, { position: { x: 1, y: 1 } });
    const b = await insertPlayer(game._id, { position: { x: 3, y: 1 } });

    await GameLogic.executeRollers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(a._id)).position).toEqual({ x: 1, y: 1 });
    expect((await Players.findOneAsync(b._id)).position).toEqual({ x: 3, y: 1 });
  });

  it('a stationary robot blocks a roller move that would land on it', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.ROLLER;
    board.getTile(1, 1).move = { x: 1, y: 0 }; // -> (2,1)
    void board;
    const game = await insertGame();
    const moving = await insertPlayer(game._id, { position: { x: 1, y: 1 } });
    const stationary = await insertPlayer(game._id, { position: { x: 2, y: 1 } }); // not on a roller

    await GameLogic.executeRollers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(moving._id)).position).toEqual({ x: 1, y: 1 });
    expect((await Players.findOneAsync(stationary._id)).position).toEqual({ x: 2, y: 1 });
  });

  it('executeExpressRollers only moves speed-2 rollers', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.ROLLER;
    board.getTile(1, 1).move = { x: 1, y: 0 };
    board.getTile(1, 1).speed = 1; // NOT express
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 } });

    await GameLogic.executeExpressRollers([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).position).toEqual({ x: 1, y: 1 });
  });
});

describe('executeGears', () => {
  it('rotates a robot standing on a gear tile by the tile rotate amount', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.GEAR;
    board.getTile(1, 1).rotate = -1;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      position: { x: 1, y: 1 },
      direction: GameLogic.UP,
    });

    await GameLogic.executeGears([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).direction).toBe(GameLogic.LEFT);
  });

  it('leaves a robot off a gear tile untouched', async () => {
    stubBoard();
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      position: { x: 1, y: 1 },
      direction: GameLogic.UP,
    });

    await GameLogic.executeGears([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).direction).toBe(GameLogic.UP);
  });
});

describe('executePushers', () => {
  it('only activates a pusher matching the play phase count parity, and pushes players in its direction', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.PUSHER;
    board.getTile(1, 1).pusher_type = 1; // 'odd'
    board.getTile(1, 1).move = { x: 0, y: 1 };
    void board;
    const oddGame = await insertGame({ playPhaseCount: 1 }); // 1 % 2 === 1 -> matches 'odd'
    const onOddPhase = await insertPlayer(oddGame._id, { position: { x: 1, y: 1 } });

    await GameLogic.executePushers(await Players.find({ gameId: oddGame._id }).fetchAsync());

    expect((await Players.findOneAsync(onOddPhase._id)).position).toEqual({ x: 1, y: 2 });
  });

  it('does not activate on the non-matching phase count parity', async () => {
    const board = stubBoard();
    board.getTile(1, 1).type = Tile.PUSHER;
    board.getTile(1, 1).pusher_type = 1; // 'odd'
    board.getTile(1, 1).move = { x: 0, y: 1 };
    void board;
    const evenGame = await insertGame({ playPhaseCount: 2 }); // 2 % 2 === 0 -> does not match 'odd'
    const onEvenPhase = await insertPlayer(evenGame._id, { position: { x: 1, y: 1 } });

    await GameLogic.executePushers(await Players.find({ gameId: evenGame._id }).fetchAsync());

    expect((await Players.findOneAsync(onEvenPhase._id)).position).toEqual({ x: 1, y: 1 });
  });
});

describe('executeLasers', () => {
  it('applies floor-laser damage to a robot standing on a damaging tile', async () => {
    const board = stubBoard();
    board.getTile(1, 1).damage = 1;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 }, damage: 0 });

    await GameLogic.executeLasers([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).damage).toBe(1);
  });

  it('shoots the nearest robot in the facing direction with a clear line of sight', async () => {
    stubBoard();
    const game = await insertGame();
    const shooter = await insertPlayer(game._id, {
      position: { x: 0, y: 0 },
      direction: GameLogic.RIGHT,
    });
    const victim = await insertPlayer(game._id, { position: { x: 3, y: 0 }, damage: 0 });
    void shooter;

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(victim._id)).damage).toBe(1);
  });

  it('a wall blocks the laser beam', async () => {
    const board = stubBoard();
    board.getTile(1, 0).addWall(GameLogic.RIGHT);
    void board;
    const game = await insertGame();
    const shooter = await insertPlayer(game._id, {
      position: { x: 0, y: 0 },
      direction: GameLogic.RIGHT,
    });
    const victim = await insertPlayer(game._id, { position: { x: 3, y: 0 }, damage: 0 });
    void shooter;

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(victim._id)).damage).toBe(0);
  });

  it('rear-firing_laser also shoots a second victim directly behind the robot', async () => {
    stubBoard();
    const game = await insertGame();
    const shooter = await insertPlayer(game._id, {
      position: { x: 2, y: 0 },
      direction: GameLogic.RIGHT,
      optionCards: { 'rear-firing_laser': true },
    });
    void shooter;
    const front = await insertPlayer(game._id, { position: { x: 4, y: 0 }, damage: 0 });
    const behind = await insertPlayer(game._id, { position: { x: 0, y: 0 }, damage: 0 });

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(front._id)).damage).toBe(1);
    expect((await Players.findOneAsync(behind._id)).damage).toBe(1);
  });

  it('keeps the length of the rear beam apart from the front one', async () => {
    stubBoard();
    const game = await insertGame();
    const shooter = await insertPlayer(game._id, {
      position: { x: 2, y: 0 },
      direction: GameLogic.RIGHT,
      optionCards: { 'rear-firing_laser': true },
    });
    await insertPlayer(game._id, { position: { x: 3, y: 0 } });

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    // The robot next to it in front, the edge of the board behind.
    expect(await Players.findOneAsync(shooter._id)).toMatchObject({
      shotDistance: 1,
      rearShotDistance: 2,
    });
  });

  // It goes through one thing, a wall or a robot, and never a second one.
  it.each([
    ['two of three robots in a line', [], [3, 5, 6], [1, 1, 0]],
    ['the first of two robots behind a wall', [1], [3, 5], [1, 0]],
    ['the robot before a wall, and not the one behind it', [3], [2, 5], [1, 0]],
    ['no robot behind two walls', [1, 3], [5], [0]],
  ])('high-power laser hits %s', async (_, walls, columns, expected) => {
    const board = stubBoard(9, 6);
    for (const x of walls) board.addWall(x, 1, 'right');
    const game = await insertGame();
    await insertPlayer(game._id, {
      position: { x: 0, y: 1 },
      direction: GameLogic.RIGHT,
      optionCards: { 'high-power_laser': true },
    });
    const targets = [];
    for (const x of columns) {
      const target = { position: { x, y: 1 }, direction: GameLogic.UP, damage: 0 };
      targets.push(await insertPlayer(game._id, target));
    }

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    const damage = [];
    for (const { _id } of targets) damage.push((await Players.findOneAsync(_id)).damage);
    expect(damage).toEqual(expected);
  });

  // Both cards say "main laser": the rear one is always a plain laser.
  describe('rear-firing laser beside high-power and double-barreled', () => {
    const shoot = async (...columns) => {
      const game = await insertGame();
      const shooter = await insertPlayer(game._id, {
        position: { x: 4, y: 1 },
        direction: GameLogic.RIGHT,
        optionCards: {
          'rear-firing_laser': true,
          'high-power_laser': true,
          'double-barreled_laser': true,
        },
        tally: newTally(),
      });
      const targets = [];
      for (const x of columns) {
        const target = { position: { x, y: 1 }, direction: GameLogic.UP, damage: 0 };
        targets.push(await insertPlayer(game._id, target));
      }
      await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());
      const damage = [];
      for (const { _id } of targets) damage.push((await Players.findOneAsync(_id)).damage);
      return { damage, shooter: await Players.findOneAsync(shooter._id) };
    };

    it('goes through a robot with 2 damage each in front, and stops at the first with 1 behind', async () => {
      stubBoard(9, 6);
      const { damage, shooter } = await shoot(5, 6, 3, 2);

      expect(damage).toEqual([2, 2, 1, 0]);
      expect(shooter).toMatchObject({ shotDistance: 2, rearShotDistance: 1 });
      expect(shooter.tally.hitsGiven).toBe(5);
    });

    it('goes through a wall in front, and not behind', async () => {
      const board = stubBoard(9, 6);
      board.addWall(4, 1, 'right');
      board.addWall(4, 1, 'left');

      const { damage, shooter } = await shoot(6, 2);

      expect(damage).toEqual([2, 0]);
      expect(shooter).toMatchObject({ shotDistance: 2, rearShotDistance: 0 });
    });
  });

  // Its own hit saves the whole row after the shot wrote the length.
  it('keeps the length of the beam of a robot that is shot back', async () => {
    stubBoard();
    const game = await insertGame();
    const a = await insertPlayer(game._id, {
      position: { x: 0, y: 0 },
      direction: GameLogic.RIGHT,
      shotDistance: 5,
    });
    await insertPlayer(game._id, { position: { x: 2, y: 0 }, direction: GameLogic.LEFT });

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    expect(await Players.findOneAsync(a._id)).toMatchObject({ damage: 1, shotDistance: 2 });
  });

  it('a powered-down robot never fires its laser', async () => {
    stubBoard();
    const game = await insertGame();
    const poweredDown = await insertPlayer(game._id, {
      position: { x: 0, y: 0 },
      direction: GameLogic.RIGHT,
      powerState: GameLogic.OFF,
    });
    const inLineOfFire = await insertPlayer(game._id, { position: { x: 3, y: 0 }, damage: 0 });
    void poweredDown;

    await GameLogic.executeLasers(await Players.find({ gameId: game._id }).fetchAsync());

    expect((await Players.findOneAsync(inLineOfFire._id)).damage).toBe(0);
  });
});

// Rules.pdf p.8 ("Repairs & Upgrades"): every repair space discards 1 Damage token,
// and a wrench/hammer (option) space also draws an Option card. Checkpoint flags count
// as single repair sites — setup places a number sticker and a single wrench on each
// flag.
describe('executeRepairs', () => {
  it('a plain repair tile heals 1 damage', async () => {
    const board = stubBoard();
    board.getTile(1, 1).repair = true;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 }, damage: 5 });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).damage).toBe(4);
  });

  it('never heals below 0 damage', async () => {
    const board = stubBoard();
    board.getTile(1, 1).repair = true;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 }, damage: 0 });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).damage).toBe(0);
  });

  it('a checkpoint tile heals 1 damage (its flag carries a single wrench), and only once despite also carrying `.repair`', async () => {
    const board = stubBoard();
    board.getTile(1, 1).addCheckpoint(1); // sets checkpoint=1 AND repair=true
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 }, damage: 5 });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    expect((await Players.findOneAsync(player._id)).damage).toBe(4); // -1 once, not -2
  });

  // Rules.pdf p.9: repairs land before the power-up decision, so a robot still powered
  // down gets neither the heal nor the option card.
  it('a powered-down robot on an option tile is neither healed nor given a card', async () => {
    const board = stubBoard();
    board.getTile(1, 1).option = true;
    board.getTile(1, 1).repair = true;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      position: { x: 1, y: 1 },
      damage: 5,
      powerState: GameLogic.OFF,
      optionCards: {},
    });
    await insertDeck(game._id, { optionCards: ['rear-firing_laser'] });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.damage).toBe(5);
    expect(doc.optionCards['rear-firing_laser']).toBeUndefined();
    expect((await Decks.findOneAsync({ gameId: game._id })).optionCards).toEqual([
      'rear-firing_laser',
    ]);
  });

  it('an option tile draws a card and heals 1, taking priority over its own `.repair` flag', async () => {
    const board = stubBoard();
    board.getTile(1, 1).option = true;
    board.getTile(1, 1).repair = true; // setOption always sets both
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      position: { x: 1, y: 1 },
      damage: 5,
      optionCards: {},
    });
    await insertDeck(game._id, { optionCards: ['rear-firing_laser'] });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.damage).toBe(4); // -1 once, not -2
    expect(doc.optionCards['rear-firing_laser']).toBe(true);
    // The draw happens inside the repairs phase with no other visual, so it must
    // announce itself (with the card's display title) in chat.
    const messages = (await Chat.find({ gameId: game._id }).fetchAsync()).map((c) => c.message);
    expect(messages).toContain('bot drew option card Rear-firing Laser');
  });

  it('recycles the shuffled discard pile into the option draw pile when it runs dry', async () => {
    const board = stubBoard();
    board.getTile(1, 1).option = true;
    board.getTile(1, 1).repair = true;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 }, damage: 0 });
    await insertDeck(game._id, { optionCards: [], discardedOptionCards: ['rear-firing_laser'] });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.optionCards['rear-firing_laser']).toBe(true);
    const deckDoc = await Decks.findOneAsync({ gameId: game._id });
    expect(deckDoc.optionCards).toEqual([]); // the recycled pile's only card was drawn
    expect(deckDoc.discardedOptionCards).toEqual([]); // moved out, not copied
  });

  it('draws nothing when both option piles are empty (the tile still heals)', async () => {
    const board = stubBoard();
    board.getTile(1, 1).option = true;
    board.getTile(1, 1).repair = true;
    void board;
    const game = await insertGame();
    const player = await insertPlayer(game._id, { position: { x: 1, y: 1 }, damage: 5 });
    await insertDeck(game._id, { optionCards: [], discardedOptionCards: [] });

    await GameLogic.executeRepairs([await Players.findOneAsync(player._id)]);

    const doc = await Players.findOneAsync(player._id);
    expect(doc.optionCards).toEqual({});
    expect(doc.damage).toBe(4);
    // no draw happened, so nothing to announce
    expect(await Chat.find({ gameId: game._id }).countAsync()).toBe(0);
    const deckDoc = await Decks.findOneAsync({ gameId: game._id });
    expect(deckDoc.optionCards).toEqual([]);
  });
});

describe('a volley and an ablative coat', () => {
  const coat = (used) => ({ optionCards: { ablative_coat: true }, ablativeCoat: used });
  const setUp = async (...robots) => {
    const game = await insertGame();
    const inserted = [];
    for (const robot of robots) {
      const player = await insertPlayer(game._id, { tally: newTally(), ...robot });
      await insertCards(player._id, game._id);
      inserted.push(player);
    }
    await insertDeck(game._id);
    return inserted;
  };
  const play = async (promise) => {
    await vi.runAllTimersAsync();
    await promise;
  };
  const row = (player) => Players.findOneAsync(player._id);

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it.each([
    ['2', {}, 2],
    ['0 with superior_archive', { optionCards: { superior_archive: true } }, 0],
  ])('leaves a robot destroyed by its first hit at damage %s', async (_, extra, damage) => {
    stubBoard();
    const shooter = { position: { x: 0, y: 1 }, direction: GameLogic.RIGHT };
    const [a, b] = await setUp(
      { ...shooter, optionCards: { 'double-barreled_laser': true } },
      { position: { x: 3, y: 1 }, direction: GameLogic.UP, damage: 9, ...extra }
    );

    await play(GameLogic.executeLasers([a, b]));

    const { lives, tally, ...victim } = await row(b);
    expect(lives).toBe(2);
    expect(victim.damage).toBe(damage);
    expect(tally).toMatchObject({ hitsTaken: 1, shotDown: 1 });
  });

  it.each([
    ['a new coat soaks up a double laser whole', null, 2, { damage: 0, ablativeCoat: 2 }],
    ['the last of a coat takes its share, and the robot the rest', 2, 2, { damage: 1 }],
    ['a new coat stops 3 of 4', null, 4, { damage: 1 }],
  ])('%s', async (_, used, strength, expected) => {
    const board = stubBoard();
    board.getTile(1, 1).damage = strength;
    const [a] = await setUp({ position: { x: 1, y: 1 }, direction: GameLogic.UP, ...coat(used) });

    await play(GameLogic.executeLasers([a]));

    const doc = await row(a);
    expect(doc).toMatchObject(expected);
    if (expected.damage > 0) {
      expect(doc.ablativeCoat).toBeNull();
      expect(doc.optionCards).toEqual({});
      const deck = await Decks.findOneAsync({ gameId: a.gameId });
      expect(deck.discardedOptionCards).toEqual(['ablative_coat']);
    }
  });

  // One line a shot, with the damage the robot really has after it.
  it.each([
    ['a plain hit', {}, { damage: 2 }, '30% damaged'],
    ['a double-barreled hit', { 'double-barreled_laser': true }, { damage: 2 }, '40% damaged'],
    ['a hit the coat soaks up', {}, { damage: 2, ...coat(null) }, '20% damaged'],
    [
      'a double-barreled hit the coat soaks up half of',
      { 'double-barreled_laser': true },
      { damage: 2, ...coat(2) },
      '30% damaged',
    ],
  ])('names the damage after %s in the chat', async (_, optionCards, victim, total) => {
    stubBoard();
    const [a, b] = await setUp(
      { name: 'a', position: { x: 0, y: 1 }, direction: GameLogic.RIGHT, optionCards },
      { name: 'b', position: { x: 3, y: 1 }, direction: GameLogic.UP, ...victim }
    );

    await play(GameLogic.executeLasers([a, b]));

    const lines = (await Chat.find({ gameId: a.gameId }).fetchAsync()).map((c) => c.message);
    expect(lines.filter((line) => line.includes('was shot'))).toEqual([
      `b was shot by a, ${total}`,
    ]);
  });

  it('says who shot a robot before it died, and only counts a hit after that', async () => {
    stubBoard();
    const right = { direction: GameLogic.RIGHT };
    const [a, b, c] = await setUp(
      { name: 'a', position: { x: 0, y: 1 }, ...right },
      { name: 'b', position: { x: 3, y: 1 }, direction: GameLogic.UP, damage: 9 },
      { name: 'c', position: { x: 5, y: 1 }, direction: GameLogic.LEFT }
    );

    await play(GameLogic.executeLasers([a, b, c]));

    const lines = (await Chat.find({ gameId: a.gameId }).fetchAsync()).map((c) => c.message);
    expect(lines).toEqual(['b was shot by a, 100% damaged', 'b died! (lives: 2, 20% damaged)']);
    expect(await row(b)).toMatchObject({ lives: 2, damage: 2 });
    expect((await row(c)).tally.hitsGiven).toBe(1);
  });

  it('says no more than 100% when a strong board laser goes over it', async () => {
    const board = stubBoard();
    board.getTile(1, 1).damage = 3;
    const [a] = await setUp({ name: 'a', position: { x: 1, y: 1 }, damage: 8 });

    await play(GameLogic.executeLasers([a]));

    const lines = (await Chat.find({ gameId: a.gameId }).fetchAsync()).map((c) => c.message);
    expect(lines).toContain('a was hit by a laser, 100% damaged');
  });

  it('loses the wear of the coat with the coat, when the robot is destroyed', async () => {
    const board = stubBoard();
    board.getTile(2, 1).type = Tile.VOID;
    const [a] = await setUp({
      position: { x: 1, y: 1 },
      direction: GameLogic.RIGHT,
      ...coat(2),
    });

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect(await row(a)).toMatchObject({ lives: 2, optionCards: {}, ablativeCoat: null });
  });
});

describe('the counters for the stats', () => {
  const setUp = async (...robots) => {
    const game = await insertGame();
    const inserted = [];
    for (const robot of robots) {
      const player = await insertPlayer(game._id, { tally: newTally(), ...robot });
      await insertCards(player._id, game._id);
      inserted.push(player);
    }
    await insertDeck(game._id);
    return inserted;
  };
  // Only what is not zero, so a counter that moved and should not have fails the test.
  const counted = async (player) => {
    const { tally } = await Players.findOneAsync(player._id);
    return Object.fromEntries(Object.entries(tally).filter(([, n]) => n !== 0));
  };
  const play = async (promise) => {
    await vi.runAllTimersAsync();
    await promise;
  };
  const at = (x, y, extra = {}) => ({ position: { x, y }, direction: GameLogic.RIGHT, ...extra });
  const row = async (player) => Players.findOneAsync(player._id);

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('credits a chain push to the robot that played the card', async () => {
    stubBoard();
    const [a, b, c] = await setUp(at(0, 1), at(1, 1), at(2, 1));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect(await counted(a)).toEqual({ pushes: 2 });
    expect(await counted(b)).toEqual({ timesPushed: 1 });
    expect(await counted(c)).toEqual({ timesPushed: 1 });
  });

  it('counts all six robots pushed in one line', async () => {
    stubBoard(9, 6);
    const [a, ...line] = await setUp(
      ...[1, 2, 3, 4, 5, 6, 7].map((x) => ({
        name: `r${x}`,
        position: { x, y: 1 },
        direction: GameLogic.RIGHT,
      }))
    );

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect(await counted(a)).toEqual({ pushes: 6 });
    for (const robot of line) expect(await counted(robot)).toEqual({ timesPushed: 1 });
  });

  it('counts a robot once per card, however far it goes, and again for the next card', async () => {
    stubBoard(9, 6);
    const [a, b] = await setUp(at(0, 1), at(1, 1));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD_3));
    expect(await counted(a)).toEqual({ pushes: 1 });
    expect(await counted(b)).toEqual({ timesPushed: 1 });

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));
    expect(await counted(a)).toEqual({ pushes: 2 });
    expect(await counted(b)).toEqual({ timesPushed: 2 });
  });

  it('counts no push that a wall blocks', async () => {
    const board = stubBoard();
    board.addWall(1, 1, 'right');
    const [a, b] = await setUp(at(0, 1), at(1, 1));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect((await row(a)).position).toEqual({ x: 0, y: 1 });
    expect(await counted(a)).toEqual({});
    expect(await counted(b)).toEqual({});
  });

  it('counts a robot pushed in a pit for both', async () => {
    const board = stubBoard();
    board.getTile(2, 1).type = Tile.VOID;
    const [a, b] = await setUp(at(0, 1), at(1, 1));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect(await counted(a)).toEqual({ pushes: 1, pushedOut: 1 });
    expect(await counted(b)).toEqual({ pits: 1, timesPushed: 1 });
  });

  it('counts a fall off the board', async () => {
    stubBoard();
    const [a] = await setUp(at(5, 1));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect(await counted(a)).toEqual({ edges: 1 });
  });

  it("counts a board pusher for each robot it moves, and as nobody's push", async () => {
    const board = stubBoard();
    const tile = board.getTile(1, 1);
    tile.type = Tile.PUSHER;
    tile.pusher_type = 1;
    tile.move = { x: 1, y: 0 };
    const [a, b] = await setUp(at(1, 1), at(2, 1));

    await play(GameLogic.executePushers([await row(a), await row(b)]));

    expect((await row(b)).position).toEqual({ x: 3, y: 1 });
    expect(await counted(a)).toEqual({ pusherMoves: 1 });
    expect(await counted(b)).toEqual({ pusherMoves: 1 });
  });

  it('counts each tile a belt carries a robot, two on an express belt, and none when blocked', async () => {
    const board = stubBoard();
    const belt = (x, y, speed) =>
      Object.assign(board.getTile(x, y), {
        type: Tile.ROLLER,
        speed,
        move: { x: 1, y: 0 },
        rotate: 0,
      });
    belt(0, 1, 2);
    belt(1, 1, 2);
    belt(0, 3, 1);
    const [express, stuck, still] = await setUp(at(0, 1), at(0, 3), at(1, 3));
    const all = async () => [await row(express), await row(stuck), await row(still)];

    await play(GameLogic.executeRollers(await all()));
    await play(GameLogic.executeExpressRollers(await all()));

    expect((await row(express)).position).toEqual({ x: 2, y: 1 });
    expect(await counted(express)).toEqual({ beltTiles: 2 });
    expect(await counted(stuck)).toEqual({});
    expect(await counted(still)).toEqual({});
  });

  it('counts a turn by a gear', async () => {
    const board = stubBoard();
    Object.assign(board.getTile(1, 1), { type: Tile.GEAR, rotate: 1 });
    const [a, b] = await setUp(at(1, 1), at(3, 3));

    await play(GameLogic.executeGears([a, b]));

    expect(await counted(a)).toEqual({ gearTurns: 1 });
    expect(await counted(b)).toEqual({});
  });

  it('counts ramming gear as a hit', async () => {
    stubBoard();
    const [a, b] = await setUp(at(0, 1, { optionCards: { ramming_gear: true } }), at(1, 1));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

    expect(await counted(a)).toEqual({ pushes: 1, hitsGiven: 1 });
    expect(await counted(b)).toEqual({ hitsTaken: 1, timesPushed: 1 });
  });

  describe('ramming gear on a robot that somebody else moves', () => {
    const gear = { optionCards: { ramming_gear: true } };

    it.each([
      ['pushed along', false],
      ['held by a wall', true],
    ])('does nothing in the middle of a push, %s', async (_, wall) => {
      const board = stubBoard(9, 6);
      if (wall) board.addWall(3, 1, 'right');
      const robots = await setUp(at(1, 1), at(2, 1, gear), at(3, 1));

      await play(GameLogic.playCard(robots[0], CARD.STEP_FORWARD));

      const rows = await Promise.all(robots.map(row));
      expect(rows.map(({ position }) => position.x)).toEqual(wall ? [1, 2, 3] : [2, 3, 4]);
      expect(rows.map(({ damage }) => damage)).toEqual([0, 0, 0]);
    });

    it("does nothing when the board's pusher shoves it into a robot", async () => {
      const board = stubBoard();
      Object.assign(board.getTile(1, 1), {
        type: Tile.PUSHER,
        move: { x: 1, y: 0 },
        pusher_type: 1,
      });
      const [a, b] = await setUp(at(1, 1, gear), at(2, 1));

      await play(GameLogic.executePushers([await row(a), await row(b)]));

      expect((await row(b)).position).toEqual({ x: 3, y: 1 });
      expect((await row(b)).damage).toBe(0);
    });
  });

  describe('ramming gear, with the push blocked by a wall', () => {
    const bump = async (card, ahead = {}) => {
      const board = stubBoard(9, 6);
      board.addWall(2, 1, 'right');
      const robots = await setUp(
        at(1, 1, { optionCards: { ramming_gear: true } }),
        at(2, 1, ahead)
      );
      await play(GameLogic.playCard(robots[0], card));
      return robots;
    };

    it.each([
      ['1', CARD.STEP_FORWARD],
      ['3', CARD.STEP_FORWARD_3],
    ])('does 1 damage for a move %s card', async (_, card) => {
      const [a, b] = await bump(card);

      expect((await row(a)).position).toEqual({ x: 1, y: 1 });
      expect(await row(b)).toMatchObject({ position: { x: 2, y: 1 }, damage: 1 });
      expect(await counted(a)).toEqual({ hitsGiven: 1 });
      expect(await counted(b)).toEqual({ hitsTaken: 1 });
    });

    it('destroys a robot that has no room for more damage', async () => {
      const [a, b] = await bump(CARD.STEP_FORWARD, { damage: 9 });

      expect((await row(a)).position).toEqual({ x: 1, y: 1 });
      expect(await row(b)).toMatchObject({ lives: 2, needsRespawn: true, damage: 2 });
      expect(await counted(b)).toEqual({ hitsTaken: 1, shotDown: 1 });
    });

    it('takes one hit from an ablative coat, not one per step', async () => {
      const [, b] = await bump(CARD.STEP_FORWARD_3, {
        optionCards: { ablative_coat: true },
        ablativeCoat: null,
      });

      expect(await row(b)).toMatchObject({ damage: 0, ablativeCoat: 1 });
    });

    it('does it to the robot it touches, not to the one behind', async () => {
      const board = stubBoard(9, 6);
      board.addWall(3, 1, 'right');
      const [a, b, c] = await setUp(
        at(1, 1, { optionCards: { ramming_gear: true } }),
        at(2, 1),
        at(3, 1)
      );

      await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

      expect((await row(b)).damage).toBe(1);
      expect((await row(c)).damage).toBe(0);
    });

    it('does nothing through a wall between the two', async () => {
      const board = stubBoard(9, 6);
      board.addWall(1, 1, 'right');
      const [a, b] = await setUp(at(1, 1, { optionCards: { ramming_gear: true } }), at(2, 1));

      await play(GameLogic.playCard(a, CARD.STEP_FORWARD));

      expect((await row(b)).damage).toBe(0);
    });
  });

  it('counts the strength of a board laser, and the robot it destroys', async () => {
    const board = stubBoard();
    board.getTile(1, 1).damage = 2;
    const [a] = await setUp(at(1, 1, { damage: 8 }));

    await play(GameLogic.executeLasers([a]));

    expect((await row(a)).lives).toBe(2);
    expect(await counted(a)).toEqual({ boardDamage: 2, shotDown: 1 });
  });

  it('counts robot lasers: two that face each other, one of them double-barreled', async () => {
    stubBoard();
    const [a, b] = await setUp(
      at(0, 1, { optionCards: { 'double-barreled_laser': true } }),
      at(3, 1, { direction: GameLogic.LEFT })
    );

    await play(GameLogic.executeLasers([a, b]));

    expect(await counted(a)).toEqual({ hitsGiven: 2, hitsTaken: 1 });
    expect(await counted(b)).toEqual({ hitsGiven: 1, hitsTaken: 2 });
  });

  it('counts a hit that an ablative coat soaks up', async () => {
    stubBoard();
    const [a, b] = await setUp(
      at(0, 1),
      at(3, 1, { optionCards: { ablative_coat: true }, ablativeCoat: null })
    );

    await play(GameLogic.executeLasers([a, b]));

    expect((await row(b)).damage).toBe(0);
    expect(await counted(a)).toEqual({ hitsGiven: 1 });
    expect(await counted(b)).toEqual({ hitsTaken: 1 });
  });

  it('counts an option card drawn, and not one the empty piles could not give', async () => {
    const board = stubBoard();
    board.getTile(1, 1).option = true;
    const [a] = await setUp(at(1, 1));

    await play(GameLogic.executeRepairs([await row(a)]));
    expect(await counted(a)).toEqual({});

    await Decks.updateAsync({ gameId: a.gameId }, { $set: { optionCards: ['brakes'] } });
    await play(GameLogic.executeRepairs([await row(a)]));
    expect(await counted(a)).toEqual({ optionCards: 1 });
  });

  it('leaves a seat from before the counters without any', async () => {
    stubBoard();
    const [a, b] = await setUp(at(0, 1, { tally: undefined }), at(1, 1, { tally: undefined }));

    await play(GameLogic.playCard(a, CARD.STEP_FORWARD));
    await play(GameLogic.executeLasers([await row(a), await row(b)]));

    expect((await row(a)).tally).toBeUndefined();
    expect((await row(b)).tally).toBeUndefined();
  });
});
