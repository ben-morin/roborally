import { Mongo } from 'meteor/mongo';
import { AnyOf, ID, Optional } from 'meteor/jam:easy-schema';
import { CardLogic } from '../both/cardlogic.ts';
import { Null } from '../both/easySchemaConfig.ts';
import { GameLogic } from '../both/gamelogic.ts';
import type { Doc } from '../both/schemas/infer.ts';
import { shuffle } from '../both/shuffle.ts';
import { Tile } from '../both/tile.ts';
import { Cards, type CardDoc } from './cards.ts';
import { Chat } from './chat.ts';
import { Decks } from './deck.ts';
import { Games, type Game } from './games.ts';

// The damage an ablative coat takes before it is spent.
const ABLATIVE_COAT = 3;

// The document's fields and the transform's methods, merged: the interface carries the fields
// so `this` is typed inside the class, and `Object.create(Player.prototype)` below is what
// joins the two at runtime — through the prototype, not a constructor. `PlayerDoc` is declared
// with the schema further down, where the fields are.
export interface Player extends PlayerDoc {}
export class Player {
  // A player always belongs to a game, so the reads below assert rather than narrow: the
  // `joinGame` insert writes `gameId` and `leaveGame` removes the player with the game.
  game() {
    return Games.findOne(this.gameId)!;
  }
  async gameAsync() {
    return Games.findOneAsync(this.gameId) as Promise<Game>;
  }
  board() {
    return Games.findOne(this.gameId)!.board();
  }
  async boardAsync() {
    const game = (await Games.findOneAsync(this.gameId))!;
    return game.board();
  }
  tile() {
    return this.board().getTile(this.position.x, this.position.y);
  }
  async tileAsync() {
    const board = await this.boardAsync();
    return board.getTile(this.position.x, this.position.y);
  }
  getHandCards() {
    const c = Cards.findOne({ playerId: this._id });
    return c ? c.handCards : [];
  }
  async getHandCardsAsync() {
    const c = await Cards.findOneAsync({ playerId: this._id });
    return c ? c.handCards : [];
  }
  getChosenCards() {
    const c = Cards.findOne({ playerId: this._id });
    return c ? c.chosenCards : [];
  }
  async getChosenCardsAsync() {
    const c = await Cards.findOneAsync({ playerId: this._id });
    return c ? c.chosenCards : [];
  }
  hasOptionCard(optionName: string) {
    return Boolean(this.optionCards[optionName]);
  }
  // The register's content if this index may still be changed, with the hand it was read
  // beside. A submit takes the programmed cards out of the hand, so a programmed card missing
  // from it means the submit has already checked the program.
  private async openRegisterAsync(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= this.notLockedCnt()) return;
    const doc = await Cards.findOneAsync({ playerId: this._id });
    if (!doc) return;
    const { handCards, chosenCards } = doc;
    const checked = chosenCards
      .slice(0, this.notLockedCnt())
      .some((card) => card !== CardLogic.EMPTY && !handCards.includes(card));
    return checked ? undefined : { handCards, chosenCards };
  }
  // Selects on the hand as it was read, so a submit that lands in between wins.
  private async setRegisterAsync(
    index: number,
    card: number,
    face: number,
    { handCards, chosenCards }: Pick<CardDoc, 'handCards' | 'chosenCards'>
  ) {
    const was = chosenCards[index] === CardLogic.EMPTY ? 0 : 1;
    const is = card === CardLogic.EMPTY ? 0 : 1;
    chosenCards[index] = card;
    const written = await Cards.updateAsync(
      // Mongo matches a whole array by value; @types/meteor only knows matching one element.
      { playerId: this._id, handCards } as Mongo.Selector<CardDoc>,
      { $set: { chosenCards } }
    );
    if (!written) return;
    this.cards[index] = face;
    await Players.updateAsync(
      { _id: this._id, submitted: { $ne: true } },
      { $set: { cards: this.cards }, $inc: { chosenCardsCnt: is - was } }
    );
  }
  async chooseCardAsync(card: number, index: number) {
    const open = await this.openRegisterAsync(index);
    if (!open || !open.handCards.includes(card) || open.chosenCards.includes(card)) return;
    if (Meteor.isServer) console.log('update chosen cards', index, card);
    await this.setRegisterAsync(index, card, CardLogic.COVERED, open);
  }
  async unchooseCardAsync(index: number) {
    const open = await this.openRegisterAsync(index);
    if (!open || open.chosenCards[index] === CardLogic.EMPTY) return;
    await this.setRegisterAsync(index, CardLogic.EMPTY, CardLogic.EMPTY, open);
  }
  async isOnBoardAsync() {
    const board = await this.boardAsync();
    const a = board.onBoard(this.position.x, this.position.y);
    if (!a) {
      console.log('Player fell off the board', this.name);
    }
    return a;
  }
  async isOnVoidAsync() {
    const tile = await this.tileAsync();
    const a = tile.type === Tile.VOID;
    if (a) {
      console.log('Player fell into the void', this.name);
    }
    return a;
  }
  // Persist this instance back as a whole document. Every field is written, so a field the
  // caller cleared is cleared in the database too — that is the point at the dozen sites
  // that mutate an instance across several steps and save once at the end.
  //
  // The spread is load-bearing, not tidiness: the transform hands out
  // `Object.create(Player.prototype)`, and the schema check refuses anything whose
  // prototype is not `Object.prototype` with a bare 'Expected plain object'. Own enumerable
  // properties are exactly the document's fields — the methods live on the prototype — so
  // the copy is the document and nothing else.
  async saveAsync() {
    return await Players.updateAsync(this._id, { ...this });
  }
  // In memory, for the save that follows: `saveAsync` writes the whole row, so a `$inc` in the
  // database would be lost to it. A seat from before the counters has none and gets none.
  count(counter: keyof Tally, by = 1) {
    if (this.tally) this.tally[counter] = (this.tally[counter] ?? 0) + by;
  }
  updateStartPosition() {
    // `Infer` can only make a schema's *top-level* `Optional` keys absent, so the nested
    // `direction` reads as required-but-undefined and the literal has to be asserted.
    // Leaving it out is the schema's intent — see the field's comment below.
    this.start = { x: this.position.x, y: this.position.y } as PlayerDoc['start'];
  }
  move(step: { x: number; y: number }) {
    this.position.x += step.x;
    this.position.y += step.y;
  }
  // `direction` is optional on the document but set before a robot can ever rotate:
  // `startGame` writes it with the start position, and so do every respawn and the deal
  // that seats a player after the start.
  rotate(rotation: number) {
    this.direction = this.direction! + rotation + 4;
    this.direction %= 4;
  }
  async chatAsync(msg: string, debug_info?: string | number) {
    msg = `${this.name} ${msg}`;
    await Chat.insertAsync({
      gameId: this.gameId,
      message: msg,
      submitted: new Date().getTime(),
    });
    if (debug_info !== undefined) msg += ` ${debug_info}`;
    console.log(msg);
  }
  async togglePowerDownAsync() {
    switch (this.powerState) {
      case GameLogic.DOWN:
        this.powerState = GameLogic.ON;
        break;
      case GameLogic.ON:
        this.powerState = GameLogic.DOWN;
        break;
      case GameLogic.OFF:
        this.powerState = GameLogic.ON;
        break;
    }
    console.log(`new power state ${this.powerState}`);
    await Players.updateAsync(this._id, { $set: { powerState: this.powerState } });
    return this.powerState;
  }
  isPoweredDown() {
    return this.powerState === GameLogic.OFF;
  }

  lockedCnt() {
    const locked = GameLogic.CARD_SLOTS + this.damage - CardLogic._MAX_NUMBER_OF_CARDS;
    // Damage that destroys the robot counts past the last slot.
    return Math.min(GameLogic.CARD_SLOTS, Math.max(0, locked));
  }
  notLockedCnt() {
    return GameLogic.CARD_SLOTS - this.lockedCnt();
  }
  isActive() {
    return !this.isPoweredDown() && !this.needsRespawn && this.lives > 0;
  }
  async addDamageAsync(inc: number) {
    console.debug('addDamageAsync');
    if (this.hasOptionCard('ablative_coat')) inc -= await this.soakUpAsync(inc);
    if (inc === 0) return;
    const oldLockedCnt = this.lockedCnt();
    this.damage += inc;
    const newLockedCnt = this.lockedCnt();
    if (this.isPoweredDown() && newLockedCnt > oldLockedCnt) {
      // powered down robot has no cards, so draw from the deck for slots that
      // are NEWLY locked by this damage. Already-locked slots keep their card.
      const game = await this.gameAsync();
      const deck = await game.getDeckAsync();
      const chosenCards = await this.getChosenCardsAsync();
      for (
        let slot = GameLogic.CARD_SLOTS - newLockedCnt;
        slot < GameLogic.CARD_SLOTS - oldLockedCnt;
        slot++
      ) {
        const card = deck.cards.shift();
        // The deck holds more cards than every hand together can, so an empty one is a
        // bug rather than a state to put `undefined` in a slot for.
        if (card === undefined) {
          throw new Error(`Deck exhausted for game ${game._id}`);
        }
        // A robot that stayed down can still hold the card of a lock that its repair opened.
        if (chosenCards[slot] !== CardLogic.EMPTY) deck.cards.push(chosenCards[slot]);
        this.cards[slot] = card;
        chosenCards[slot] = card;
      }
      await deck.saveAsync();
      await this.saveAsync();
      await Cards.updateAsync(
        { playerId: this._id },
        {
          $set: {
            chosenCards,
          },
        }
      );
    }
  }
  // How much of the damage the ablative coat takes: what is left of its 3.
  private async soakUpAsync(damage: number) {
    const used = this.ablativeCoat ?? 0;
    const soaked = Math.min(damage, ABLATIVE_COAT - used);
    this.ablativeCoat = used + soaked;
    if (this.ablativeCoat >= ABLATIVE_COAT) await this.discardOptionCardAsync('ablative_coat');
    await Players.updateAsync(this._id, {
      $set: {
        ablativeCoat: this.ablativeCoat,
        optionCards: this.optionCards,
      },
    });
    return soaked;
  }
  async drawOptionCardAsync() {
    const game = await this.gameAsync();
    const gameId = game._id;
    // Every game has a deck by the time option cards are drawn: the repairs phase runs
    // after a deal, and the deal is what creates one.
    const deckDoc = (await Decks.findOneAsync({ gameId }))!;
    let { optionCards, discardedOptionCards } = deckDoc;
    // An empty draw pile takes the shuffled discard pile as its refill; with both
    // piles empty no card is drawn and the player simply gets nothing.
    if (!optionCards.length && discardedOptionCards.length) {
      optionCards = shuffle(discardedOptionCards);
      discardedOptionCards = [];
    }
    if (optionCards.length) {
      // Guarded by the `optionCards.length` check on the line above.
      const name = optionCards.pop()!;
      this.optionCards[name] = true;
      this.count('optionCards');
      await Decks.updateAsync({ gameId }, { $set: { optionCards, discardedOptionCards } });
      // Announce the draw: it happens inside the repairs phase with no other visual,
      // so without this line players only discover the card by inspecting the panel.
      await this.chatAsync(`drew option card ${CardLogic.getOptionTitle(name)}`);
    }
  }
  async discardOptionCardAsync(name: string) {
    delete this.optionCards[name];
    // The wear is the card's, not the robot's: it goes when the coat goes, and only then.
    if (name === 'ablative_coat') this.ablativeCoat = null;
    await this.optionCardToPileAsync(name);
  }
  // The deck's side of a discard and its chat line, for a card already off the robot.
  async optionCardToPileAsync(name: string) {
    const gameId = this.gameId;
    // A name the catalogue no longer has must not go back into the pile — it would only be
    // dealt again as a card nothing can describe — so drop it and leave the pile alone.
    if (!CardLogic.isOptionCard(name)) {
      console.error(`Dropping unknown option card ${name} held by ${this.name}`);
      return;
    }
    // A card can only be discarded if it was drawn, so the deck it came from is there.
    const deckDoc = (await Decks.findOneAsync({ gameId }))!;
    const discarded = deckDoc.discardedOptionCards;
    discarded.push(name);
    await Decks.updateAsync({ gameId }, { $set: { discardedOptionCards: discarded } });
    // Announce the discard for the same reason as the draw: both circuit_breaker
    // (deal phase) and ablative_coat (mid-laser-fire) discard with no visual cue.
    await this.chatAsync(`discarded option card ${CardLogic.getOptionTitle(name)}`);
  }
}

// The whole player document. The block above the divider is what every new seat gets
// (`newPlayerDoc` below); everything below it is added once a game starts — by `startGame`,
// or in the insert itself for a seat taken after the start — then by a `$set` or by one of
// the dozen sites that persist a transform instance back whole. Both halves have to be here:
// a whole-document write is checked against the full schema, and the database validator
// generates `additionalProperties: false`, so a field the schema does not name is refused.
//
// A whole-document write is safe to check this way because the transform puts its methods
// on the prototype — an instance's own enumerable properties are exactly the document's
// fields.
const schema = {
  _id: ID,
  gameId: String,
  userId: String,
  name: String,
  lives: Number,
  damage: Number,
  visited_checkpoints: Number,
  needsRespawn: Boolean,
  // GameLogic.DOWN 2 / OFF 4 / ON 5.
  powerState: Number,
  optionalInstantPowerDown: Boolean,
  // {-1, -1} until the game starts, and y = board.height while parked off the board.
  position: { x: Number, y: Number },
  chosenCardsCnt: Number,
  // A dynamic map, option name -> true. Bare `Object` on purpose: the keys are card
  // names, so listing them here would be a second copy of CardLogic's option deck.
  optionCards: Object,
  // The five register slots: a card id, or one of the CardLogic sentinels -1..-4.
  cards: [Number],
  // Hits soaked by an ablative coat, 0..2 — then null when the card is spent, which is
  // also what `joinGame` seeds and what the startup backfill in server/backfill.ts fills in
  // on players who predate the key. `AnyOf(X, Null)` rather than `Optional(AnyOf(X,
  // Null))`: the third state, absent, meant nothing to any reader.
  ablativeCoat: AnyOf(Number, Null),
  // --- everything below arrives later ---
  //
  // 0..3, set when the game starts and on respawn.
  direction: Optional(Number),
  // A stringified array index — see the `for...in` note in both/methods/games.ts.
  robotId: Optional(String),
  // `startGame`, or the deal for a seat taken after the start, writes the board's startpoint,
  // {x, y, direction}; the first checkpoint or repair tile then REPLACES it with {x, y}
  // only, so `direction` has to stay optional.
  start: Optional({ x: Number, y: Number, direction: Optional(Number) }),
  submitted: Optional(Boolean),
  playedCardsCnt: Optional(Number),
  // How far this player's laser reached, for drawing the beam.
  shotDistance: Optional(Number),
  // The same for the rear-firing laser. It stays after the card is lost, so read it with the card.
  rearShotDistance: Optional(Number),
  // True from a death with two option cards or more until one is lost, in the reentry. The loss
  // selects on it, so the player and the clock answering together cannot take two.
  owesOptionCard: Optional(Boolean),
  // What this robot did and suffered in this game, for the site's stats. On this row because the
  // segment snapshot restores it, so a replayed turn is not counted twice. Absent on a seat from
  // before the counters: not zero. Null is a counter nobody kept.
  tally: Optional({
    // Robots its own card moved, each once per card, and how many of those it destroyed.
    pushes: AnyOf(Number, Null),
    pushedOut: AnyOf(Number, Null),
    // The other side of `pushes`.
    timesPushed: AnyOf(Number, Null),
    // Robot lasers and ramming gear. A hit an ablative coat soaks up counts.
    hitsGiven: AnyOf(Number, Null),
    hitsTaken: AnyOf(Number, Null),
    // A double laser is 2.
    boardDamage: AnyOf(Number, Null),
    // What the board did to it: tiles carried by belts, turns by gears, moves by its pushers.
    beltTiles: AnyOf(Number, Null),
    gearTurns: AnyOf(Number, Null),
    pusherMoves: AnyOf(Number, Null),
    // How it was destroyed: in a pit, off the board, or by damage.
    pits: AnyOf(Number, Null),
    edges: AnyOf(Number, Null),
    shotDown: AnyOf(Number, Null),
    // Rounds played powered down.
    roundsDown: AnyOf(Number, Null),
    // Drawn, not held.
    optionCards: AnyOf(Number, Null),
  }),
};

export type PlayerDoc = Doc<typeof schema>;
export type Tally = NonNullable<PlayerDoc['tally']>;

export function newTally(): Tally {
  return {
    pushes: 0,
    pushedOut: 0,
    timesPushed: 0,
    hitsGiven: 0,
    hitsTaken: 0,
    boardDamage: 0,
    beltTiles: 0,
    gearTurns: 0,
    pusherMoves: 0,
    pits: 0,
    edges: 0,
    shotDown: 0,
    roundsDown: 0,
    optionCards: 0,
  };
}

// The fields of a new seat, for `joinGameAsync` in the lobby and a seat taken after the start
// alike, so the two cannot drift.
export function newPlayerDoc(
  gameId: string,
  userId: string,
  name: string,
  boardName: string
): Omit<PlayerDoc, '_id'> {
  return {
    gameId,
    userId,
    name,
    // The dev-test board is meant for exercising death and elimination flows quickly,
    // so seat players with two lives instead of the standard three: one respawn, then out.
    lives: boardName === 'dev_test' ? 2 : 3,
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
    // times a turn, and the schema requires the key.
    ablativeCoat: null,
    tally: newTally(),
  };
}

// A lobby seat `startGame` has not placed: no robot, and still off the board. In a started game
// it is a join that landed too late, which becomes a request (`lateJoinToRequestAsync`).
export function isUnplaced(player: Pick<PlayerDoc, 'robotId' | 'position'>) {
  return player.robotId === undefined && player.position.x < 0;
}

// The cards row a new seat gets beside its player row, for the same two callers.
export function newCardsDoc(
  gameId: string,
  playerId: string,
  userId: string
): Omit<CardDoc, '_id'> {
  return {
    gameId,
    playerId,
    userId,
    chosenCards: Array.from({ length: GameLogic.CARD_SLOTS }, () => CardLogic.EMPTY),
    handCards: [],
  };
}

// `Mongo.Collection` rather than the `Meteor.Collection` alias — see the note in
// collections/chat.ts for why the alias silently ignores the schema.
export const Players = new Mongo.Collection<PlayerDoc, Player>('players', {
  schema,
  transform(doc) {
    const newInstance = Object.create(Player.prototype);
    return Object.assign(newInstance, doc);
  },
});

Players.allow({
  insert(_userId, _doc) {
    return false;
  },
  update(_userId, _doc) {
    return false;
  },
  remove(_userId, _doc) {
    return false;
  },
});
