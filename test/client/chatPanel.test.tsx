// @vitest-environment jsdom
// The chat panel: the room's messages and the send form. modalDialogs is mocked so the handler's own decisions are what gets asserted.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../client/helper/modalDialogs.ts', () => ({
  modalAlert: vi.fn(),
}));

import { ChatScroller } from '../../client/views/chat/ChatScroller.tsx';
import { ChatPanel } from '../../client/views/chat/ChatPanel.tsx';
import { modalAlert } from '../../client/helper/modalDialogs.ts';
import { formatFullDate } from '../../client/helper/datehelper.ts';
import { GameState } from '../../both/gamestate.ts';
import { CHAT_GRACE_MS } from '../../both/methods/chat.ts';
import { Chat } from '../../collections/chat.ts';
import { insertGame } from '../helpers/fixtures.js';
import { loginAs, resetFakeCollections } from '../setup.js';
import { renderAt, resetRouter, setRoute } from '../helpers/router.tsx';
import {
  resetSubscriptions,
  setSubscriptionsLoading,
  subscriptions_,
} from '../stubs/react-meteor-data.js';

const scrollTo = vi.fn();

beforeEach(async () => {
  localStorage.clear();
  resetFakeCollections();
  resetRouter();
  // jsdom implements no scrolling at all, so the scroll-to-newest effect needs something
  // to call. Asserting on the call is also the only way out here to see that it ran.
  Element.prototype.scrollTo = scrollTo;
  await loginAs('me');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type Phase = (typeof GameState.PHASE)[keyof typeof GameState.PHASE];

/** A game the caller is looking at, mounted at its route. */
async function openGame({
  gamePhase = GameState.PHASE.PROGRAM,
  started = true,
  stopped,
}: {
  gamePhase?: Phase;
  started?: boolean;
  stopped?: number;
} = {}) {
  // The fixture reads the document straight back, so there is always one.
  const game = (await insertGame({ started, gamePhase, stopped }))!;
  setRoute(`/games/${game._id}`);
  return game;
}

describe('ChatPanel', () => {
  it('tells a player line from a system line', async () => {
    await Chat.insertAsync({ gameId: 'global', message: 'hello', submitted: 1, author: 'me' });
    await Chat.insertAsync({ gameId: 'global', message: 'me joined the game', submitted: 2 });

    const { container } = renderAt(<ChatPanel />);

    expect(screen.getByText('me')).toBeVisible();
    // A middot sits between a player's name and the message.
    expect(screen.getByText('me').parentElement).toHaveTextContent(/^me · hello$/);
    const system = container.querySelectorAll('.messages .system');
    expect(system).toHaveLength(1);
    // `.messages .system` and the display name in it are what the browser journey matches.
    expect(system[0]).toHaveTextContent('me joined the game');
    // A middot stands where a player line has its name.
    expect(system[0]).toHaveTextContent(/^· me joined the game/);
  });

  it("hides a game's system lines and shows them again, and remembers the choice", async () => {
    const { _id: gameId } = await openGame();
    await Chat.insertAsync({ gameId, message: 'hello', submitted: 1, author: 'me' });
    await Chat.insertAsync({ gameId, message: 'me was hit', submitted: 2 });
    const first = renderAt(<ChatPanel />);
    expect(screen.getByText(/was hit/)).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Hide system messages' }));
    expect(screen.queryByText(/was hit/)).toBeNull();
    expect(screen.getByText(/hello/)).toBeVisible();

    first.unmount();
    renderAt(<ChatPanel />);
    expect(screen.queryByText(/was hit/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show system messages' }));
    expect(screen.getByText(/was hit/)).toBeVisible();

    // Another window's change, as the browser tells of it.
    localStorage.setItem('chatSystemLines', 'hidden');
    act(() => {
      window.dispatchEvent(new Event('storage'));
    });
    expect(screen.queryByText(/was hit/)).toBeNull();
  });

  it("hides nothing in the site's chat, which has no button for it", async () => {
    localStorage.setItem('chatSystemLines', 'hidden');
    await Chat.insertAsync({ gameId: 'global', message: 'an old notice', submitted: 1 });
    renderAt(<ChatPanel />);

    expect(screen.getByText(/an old notice/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /system messages/ })).toBeNull();
  });

  it('keeps the choice for the page where storage is blocked', async () => {
    // The choice outlives this test in a module, so it ends where it began.
    const { _id: gameId } = await openGame();
    await Chat.insertAsync({ gameId, message: 'me was hit', submitted: 2 });
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, clear: () => {} });
    renderAt(<ChatPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Hide system messages' }));
    expect(screen.queryByText(/was hit/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show system messages' }));
    expect(screen.getByText(/was hit/)).toBeVisible();
    vi.unstubAllGlobals();
  });

  it('shows the name in white and the message muted', async () => {
    await Chat.insertAsync({ gameId: 'global', message: 'hello', submitted: 1, author: 'ann' });

    renderAt(<ChatPanel />);

    const name = screen.getByText('ann');
    expect(name).toHaveClass('text-white');
    expect(name.parentElement).toHaveClass('text-muted');
  });

  it('stamps each line with its age, and the exact date on hover', async () => {
    const at = Date.now() - 5 * 60_000;
    await Chat.insertAsync({ gameId: 'global', message: 'hello', submitted: at });

    renderAt(<ChatPanel />);

    expect(screen.getByText('5m')).toHaveAttribute('title', formatFullDate(at));
  });

  it('gives back-to-back lines from one player one name and one age', async () => {
    const at = Date.now() - 60_000;
    const said = (message: string, userId: string, submitted: number) =>
      Chat.insertAsync({ gameId: 'global', message, submitted, userId, author: userId });
    await said('hello', 'me', at);
    await said('again', 'me', at + 1_000);
    await said('hi', 'ann', at + 2_000);

    const { container } = renderAt(<ChatPanel />);

    expect(screen.getAllByText('me')).toHaveLength(1);
    // The name's line, then the group's text column that holds both messages.
    expect(screen.getByText('me').parentElement!.parentElement).toHaveTextContent(
      /me · hello.*again/
    );
    expect(container.querySelectorAll('.messages time')).toHaveLength(2);
    // The viewer's own name is the teal one.
    expect(screen.getByText('me')).toHaveClass('text-teal');
    expect(screen.getByText('ann')).not.toHaveClass('text-teal');
  });

  it("shows a renamed player's current name on lines stored under the old one", async () => {
    await Meteor.users.insertAsync({ _id: 'ann', profile: { name: 'Annie' } });
    await Chat.insertAsync({
      gameId: 'global',
      message: 'hello',
      submitted: Date.now(),
      userId: 'ann',
      author: 'ann',
    });

    renderAt(<ChatPanel />);

    expect(screen.getByText('Annie')).toBeVisible();
    expect(screen.queryByText('ann')).not.toBeInTheDocument();
  });

  it('opens on the newest message without a glide, and glides to each one after', async () => {
    await Chat.insertAsync({ gameId: 'global', message: 'hello', submitted: 1 });

    const { rerender } = renderAt(<ChatPanel />);
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: expect.any(Number), behavior: 'instant' });

    await Chat.insertAsync({ gameId: 'global', message: 'again', submitted: 2 });
    rerender(<ChatPanel />);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(scrollTo).toHaveBeenLastCalledWith({ top: expect.any(Number), behavior: 'smooth' });
  });

  it('shows no lines and does not scroll until the room has landed', async () => {
    await Chat.insertAsync({ gameId: 'global', message: 'hello', submitted: 1 });
    setSubscriptionsLoading(true);
    try {
      renderAt(<ChatPanel />);

      expect(screen.queryByText('hello')).not.toBeInTheDocument();
      expect(scrollTo).not.toHaveBeenCalled();
    } finally {
      setSubscriptionsLoading(false);
    }
  });

  describe('older lines', () => {
    const size = { scrollHeight: 0, clientHeight: 0 };
    const real = {
      scrollHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!,
      clientHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!,
    };

    // jsdom lays nothing out, so the list's sizes are told to it.
    beforeEach(() => {
      Object.assign(size, { scrollHeight: 2000, clientHeight: 300 });
      for (const name of ['scrollHeight', 'clientHeight'] as const) {
        Object.defineProperty(Element.prototype, name, {
          configurable: true,
          get: () => size[name],
        });
      }
      resetSubscriptions();
    });
    afterEach(() => {
      Object.defineProperties(Element.prototype, real);
      setSubscriptionsLoading(false);
    });

    const say = async (from: number, to: number, userId = 'ann') => {
      for (let i = from; i < to; i++) {
        await Chat.insertAsync({
          gameId: 'global',
          message: `line ${i}`,
          submitted: i,
          userId,
          author: userId,
        });
      }
    };
    const askedFor = () => subscriptions_().at(-1)?.[2];

    async function open(lines: number) {
      await say(1000, 1000 + lines);
      // No height yet: the mocked `scrollTo` leaves the list at its top, which would ask at once.
      size.clientHeight = 0;
      const view = renderAt(<ChatPanel />);
      size.clientHeight = 300;
      const list = view.container.querySelector<HTMLElement>('.messages')!; // Always drawn.
      const scroll = (top: number) => {
        list.scrollTop = top;
        fireEvent.scroll(list);
      };
      // The end, where the mocked `scrollTo` did not take it.
      scroll(1700);
      scrollTo.mockClear();
      return { ...view, list, scroll };
    }

    it('asks for a page more near the top, and not before', async () => {
      const { scroll } = await open(100);
      scroll(500);
      expect(askedFor()).toBe(100);

      scroll(40);
      expect(askedFor()).toBe(200);
    });

    it('counts the lines said since the room opened', async () => {
      const { scroll } = await open(130);
      scroll(0);
      expect(askedFor()).toBe(230);
    });

    it('asks for nothing when the whole room is here', async () => {
      const { scroll } = await open(99);
      scroll(0);
      expect(askedFor()).toBe(100);
    });

    it('never asks for more than the server sends', async () => {
      const { scroll } = await open(950);
      scroll(0);
      expect(askedFor()).toBe(1000);
      scroll(500);
      scroll(0);
      expect(askedFor()).toBe(1000);
    });

    it('asks again by itself for a list too short to scroll', async () => {
      Object.assign(size, { scrollHeight: 300 });
      await say(0, 100);
      renderAt(<ChatPanel />);
      expect(askedFor()).toBe(200);
    });

    it('keeps the lines on screen while older ones come, then the place', async () => {
      const { scroll, list, rerender } = await open(100);
      setSubscriptionsLoading(true);
      scroll(40);
      expect(screen.getByText(/line 1099/)).toBeInTheDocument();

      await say(0, 100);
      size.scrollHeight = 3500;
      setSubscriptionsLoading(false);
      rerender(<ChatPanel />);

      expect(list.scrollTop).toBe(1540);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(list.textContent!.indexOf('line 0')).toBeLessThan(
        list.textContent!.indexOf('line 1000')
      );
    });

    it('stays put for a new line while the reader is up, but goes to their own', async () => {
      const { scroll, list, rerender } = await open(100);
      scroll(500);

      await say(2000, 2001);
      size.scrollHeight = 2020;
      rerender(<ChatPanel />);
      expect(scrollTo).not.toHaveBeenCalled();
      expect(list.scrollTop).toBe(500);

      await say(2001, 2002, 'me');
      rerender(<ChatPanel />);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 2020, behavior: 'smooth' });
    });

    it('keeps the place while hidden, until a new line comes', async () => {
      const line = (i: number) => ({ _id: `l${i}`, gameId: 'g', message: `m${i}`, submitted: i });
      const draw = (count: number, shown: boolean) => (
        <ChatScroller
          feed={{
            loading: false,
            lines: Array.from({ length: count }, (_, i) => line(i)),
            loadOlder: undefined,
          }}
          shown={shown}
        />
      );
      const { container, rerender } = renderAt(draw(100, true));
      const list = container.querySelector<HTMLElement>('.messages')!; // Always drawn.
      for (const top of [1700, 900]) {
        list.scrollTop = top;
        fireEvent.scroll(list);
      }
      scrollTo.mockClear();

      rerender(draw(100, false));
      rerender(draw(100, true));
      expect(scrollTo).not.toHaveBeenCalled();
      expect(list.scrollTop).toBe(900);

      rerender(draw(100, false));
      rerender(draw(101, false));
      expect(scrollTo).toHaveBeenCalledTimes(1);
    });

    it('asks for nothing on its way to the end, whatever its place says', async () => {
      await say(0, 100);
      // The mocked `scrollTo` leaves it at the top, as a list whose dialog has just opened is.
      renderAt(<ChatPanel />);
      expect(askedFor()).toBe(100);
    });

    it('follows new lines again once the reader is back at the end', async () => {
      const { scroll, rerender } = await open(100);
      scroll(500);
      scroll(1700);

      await say(2000, 2001);
      rerender(<ChatPanel />);
      expect(scrollTo).toHaveBeenLastCalledWith({ top: 2000, behavior: 'smooth' });
    });
  });

  describe('posting', () => {
    it('sends the message to the room and clears the box', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
      const game = await openGame();

      renderAt(<ChatPanel />);
      const box = screen.getByPlaceholderText('Enter a message');
      await userEvent.type(box, 'hello');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(call).toHaveBeenCalledWith('addMessage', { gameId: game._id, message: 'hello' });
      await vi.waitFor(() => expect(box).toHaveValue(''));
    });

    it('posts to the global room off a game route', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);

      renderAt(<ChatPanel />);
      await userEvent.type(screen.getByPlaceholderText('Enter a message'), 'hi');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(call).toHaveBeenCalledWith('addMessage', { gameId: 'global', message: 'hi' });
    });

    it('sends nothing for an empty message', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);

      renderAt(<ChatPanel />);
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(call).not.toHaveBeenCalled();
    });

    it('sends nothing for a message of only spaces, and keeps it in the box', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);

      renderAt(<ChatPanel />);
      const box = screen.getByPlaceholderText('Enter a message');
      await userEvent.type(box, '   ');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));

      expect(call).not.toHaveBeenCalled();
      expect(box).toHaveValue('   ');
    });

    it('holds the box to the length the server takes', () => {
      renderAt(<ChatPanel />);

      expect(screen.getByPlaceholderText('Enter a message')).toHaveAttribute('maxLength', '500');
    });

    it('keeps the text in the box when the server rejects it', async () => {
      vi.spyOn(Meteor, 'callAsync').mockRejectedValue({ reason: 'You need to login' });

      renderAt(<ChatPanel />);
      const box = screen.getByPlaceholderText('Enter a message');
      await userEvent.type(box, 'hello');
      await userEvent.click(screen.getByRole('button', { name: 'Send' }));

      await vi.waitFor(() => expect(modalAlert).toHaveBeenCalledWith('You need to login'));
      expect(box).toHaveValue('hello');
    });
  });

  describe('after the game ends', () => {
    const endedAt = (stopped: number) => openGame({ gamePhase: GameState.PHASE.ENDED, stopped });
    const form = () => screen.queryByPlaceholderText('Enter a message');

    it('keeps the form open for the last words', async () => {
      await endedAt(Date.now());

      renderAt(<ChatPanel />);

      expect(form()).toBeVisible();
      expect(screen.queryByText('Chat closed')).not.toBeInTheDocument();
    });

    it('swaps the form for a star line once the grace is over, without a reload', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      try {
        await endedAt(Date.now() - CHAT_GRACE_MS + 1_000);
        renderAt(<ChatPanel />);
        expect(form()).toBeVisible();

        act(() => vi.advanceTimersByTime(1_000));

        expect(form()).not.toBeInTheDocument();
        expect(screen.getByText('Chat closed')).toHaveClass('sr-only');
      } finally {
        vi.useRealTimers();
      }
    });

    it('shows the star line at once for a game long over, and keeps the lines', async () => {
      const game = await endedAt(Date.now() - CHAT_GRACE_MS);
      await Chat.insertAsync({ gameId: game._id, message: 'gg', submitted: 1, author: 'ann' });

      renderAt(<ChatPanel />);

      expect(form()).not.toBeInTheDocument();
      // A star line in the form's place; the words are for a screen reader only.
      expect(screen.getByText('Chat closed')).toHaveClass('sr-only');
      expect(screen.getByText('Chat closed').previousElementSibling).toHaveClass('star-well');
      expect(screen.getByText('ann')).toBeVisible();
    });
  });
});
