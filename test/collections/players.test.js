// The one draw a Player makes on its own: a powered-down robot whose new damage locks a
// slot takes that slot's card straight off the deck.
import { beforeEach, describe, expect, it } from 'vitest';
import { resetFakeCollections } from '../setup.js';
import { CardLogic } from '../../both/cardlogic.ts';
import { GameLogic } from '../../both/gamelogic.ts';
import { Cards } from '../../collections/cards.ts';
import { Decks } from '../../collections/deck.ts';
import { Players } from '../../collections/players.ts';
import { insertGame, insertPlayer, insertCards, insertDeck } from '../helpers/fixtures.js';

beforeEach(() => resetFakeCollections());

describe('discardOptionCardAsync', () => {
  it('drops a card whose name has left the option deck, leaving the pile alone', async () => {
    const game = await insertGame();
    // A name no longer in the catalogue, as a game already in flight would still hold.
    const player = await insertPlayer(game._id, { optionCards: { dual_processor: true } });
    await insertDeck(game._id, { optionCards: [], discardedOptionCards: [] });

    await player.discardOptionCardAsync('dual_processor');

    expect(player.optionCards).toEqual({});
    const deck = await Decks.findOneAsync({ gameId: game._id });
    expect(deck.discardedOptionCards).toEqual([]);
  });

  it('discards a card the deck still has by its id', async () => {
    const game = await insertGame();
    const player = await insertPlayer(game._id, { optionCards: { extra_memory: true } });
    await insertDeck(game._id, { optionCards: [], discardedOptionCards: [] });

    await player.discardOptionCardAsync('extra_memory');

    const deck = await Decks.findOneAsync({ gameId: game._id });
    expect(deck.discardedOptionCards).toEqual(['extra_memory']);
  });
});

describe('addDamageAsync', () => {
  const E = CardLogic.EMPTY;
  // A robot that is down for the turn, with what its registers still hold; the deck has the rest.
  const poweredDown = async (damage, slots = [E, E, E, E, E]) => {
    const game = await insertGame();
    const player = await insertPlayer(game._id, {
      powerState: GameLogic.OFF,
      damage,
      cards: [...slots],
    });
    await insertCards(player._id, game._id, { handCards: [], chosenCards: [...slots] });
    const cards = Array.from({ length: 84 }, (_, id) => id).filter((id) => !slots.includes(id));
    await insertDeck(game._id, { cards });
    return player;
  };
  const program = async ({ _id }) => (await Cards.findOneAsync({ playerId: _id })).chosenCards;
  // Every card id is in the deck or in a register, once.
  const expectWholeDeck = async (player) => {
    const { cards } = await Decks.findOneAsync({ gameId: player.gameId });
    const held = (await program(player)).filter((card) => card !== E);
    expect([...cards, ...held].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 84 }, (_, id) => id)
    );
  };

  it('programs each newly locked slot of a powered-down robot from the deck, face up', async () => {
    const player = await poweredDown(3);

    await player.addDamageAsync(1);
    expect(await program(player)).toEqual([E, E, E, E, E]);
    await player.addDamageAsync(1);
    expect(await program(player)).toEqual([E, E, E, E, 0]);
    // The slot locked before keeps its card.
    await player.addDamageAsync(2);
    expect(await program(player)).toEqual([E, E, 1, 2, 0]);

    expect((await Players.findOneAsync(player._id)).cards).toEqual([E, E, 1, 2, 0]);
    await expectWholeDeck(player);
  });

  it('draws nothing for a robot that is not powered down', async () => {
    const player = await poweredDown(4, [10, 11, 12, 13, 14]);
    player.powerState = GameLogic.ON;

    await player.addDamageAsync(1);

    expect(await program(player)).toEqual([10, 11, 12, 13, 14]);
    await expectWholeDeck(player);
  });

  it.each([
    [8, 2],
    [9, 3],
  ])('draws for five slots at most, from damage %i by %i', async (damage, inc) => {
    const held = [damage === 8 ? E : 10, 11, 12, 13, 14];
    const player = await poweredDown(damage, held);

    await player.addDamageAsync(inc);

    expect(await program(player)).toEqual([damage === 8 ? 0 : 10, 11, 12, 13, 14]);
    await expectWholeDeck(player);
  });

  // Staying down repairs the robot, but its old locked card stays in the slot until the next deal.
  it('puts the card that a new one replaces back into the deck', async () => {
    const player = await poweredDown(0, [E, E, E, E, 50]);

    await player.addDamageAsync(5);

    expect(await program(player)).toEqual([E, E, E, E, 0]);
    await expectWholeDeck(player);
  });

  it('throws when a newly locked slot has no card left to draw', async () => {
    const game = await insertGame();
    // damage 4 -> 5 locks the first slot, and a powered-down robot has no hand to fill it
    const player = await insertPlayer(game._id, { powerState: GameLogic.OFF, damage: 4 });
    await insertCards(player._id, game._id);
    await insertDeck(game._id, { cards: [] });

    await expect(player.addDamageAsync(1)).rejects.toThrow(`Deck exhausted for game ${game._id}`);
  });
});
