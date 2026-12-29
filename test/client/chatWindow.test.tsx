// @vitest-environment jsdom
// The chat in a window of its own: the page in that window, and what the board page's corner
// does meanwhile. A fake channel stands for the browser's, and delivers at once.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('../../client/helper/modalDialogs.ts', async (original) => ({
  ...(await original<typeof import('../../client/helper/modalDialogs.ts')>()),
  modalAlert: vi.fn(),
}));

import { LEFT_WAIT_MS, RELOAD_WAIT_MS } from '../../client/helper/chatWindow.ts';
import { modalAlert } from '../../client/helper/modalDialogs.ts';
import { ChatDock } from '../../client/views/chat/ChatDock.tsx';
import { routes } from '../../client/views/router.tsx';
import { Chat } from '../../collections/chat.ts';
import { insertGame } from '../helpers/fixtures.js';
import { renderAt, resetRouter, setRoute } from '../helpers/router.tsx';
import { loginAs, logout, resetFakeCollections } from '../setup.js';
import { setSubscriptionsLoading } from '../stubs/react-meteor-data.js';

const channels = new Set<FakeChannel>();
let said: string[] = [];
class FakeChannel {
  onmessage: ((event: { data: string }) => void) | null = null;
  constructor(readonly name: string) {
    channels.add(this);
  }
  postMessage(data: string) {
    said.push(data);
    for (const other of [...channels]) {
      if (other !== this && other.name === this.name) other.onmessage?.({ data });
    }
  }
  close() {
    channels.delete(this);
  }
}

let gameId: string;
beforeEach(async () => {
  resetFakeCollections();
  resetRouter();
  setSubscriptionsLoading(false);
  channels.clear();
  said = [];
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  // jsdom implements no scrolling.
  Element.prototype.scrollTo = () => {};
  await loginAs('me');
  gameId = (await insertGame({ started: true, name: 'rally' }))!._id; // The fixture reads it back.
  setRoute(`/board/${gameId}`);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.mocked(modalAlert).mockClear();
});

/** The other window, as far as this one can tell. */
function otherWindow() {
  const channel = new FakeChannel(`roborally-chat-${gameId}`);
  return (news: string) => act(() => channel.postMessage(news));
}
const button = (name: string) => screen.queryByRole('button', { name });
const MOVE = 'Move the chat to its own window';

describe("the board page's corner", () => {
  /** A stand-in for the window the browser would open. */
  function stubOpen(pathname = 'blank', innerWidth = 400) {
    const popup = {
      location: { pathname, replace: vi.fn() },
      focus: vi.fn(),
      closed: false,
      innerWidth,
      innerHeight: 600,
      outerWidth: innerWidth,
      outerHeight: 650,
      resizeTo: vi.fn(),
      moveTo: vi.fn(),
    };
    // Only what the code reads of a window.
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    return { popup, open };
  }

  it('opens the window and closes itself', async () => {
    const { popup, open } = stubOpen();
    renderAt(<ChatDock />);
    await userEvent.click(button('Open the chat')!); // The dock starts closed.

    await userEvent.click(button(MOVE)!); // The open chat offers it.

    expect(open).toHaveBeenCalledWith('', `chat-${gameId}`, expect.stringContaining('popup'));
    expect(popup.location.replace).toHaveBeenCalledWith(`/board/${gameId}/chat`);
    expect(screen.queryByRole('region', { name: 'Chat' })).toBeNull();
  });

  it.each([
    ['makes a window that opened too big small again', 1440, 1],
    ['leaves the size of a right one alone', 400, 0],
  ])('%s, once', async (_name, innerWidth, times) => {
    const { popup } = stubOpen('blank', innerWidth);
    renderAt(<ChatDock />);
    await userEvent.click(button('Open the chat')!); // The dock starts closed.
    await userEvent.click(button(MOVE)!); // The open chat offers it.
    const tell = otherWindow();

    tell('here');
    // A reload of the chat window says it again, by when the size is the reader's.
    tell('here');

    expect(popup.resizeTo).toHaveBeenCalledTimes(times);
    expect(popup.moveTo).toHaveBeenCalledTimes(times);
    if (times) expect(popup.resizeTo).toHaveBeenCalledWith(400, 650);
  });

  it('says so when the browser blocks the window, and keeps the chat open', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    renderAt(<ChatDock />);
    await userEvent.click(button('Open the chat')!); // The dock starts closed.

    await userEvent.click(button(MOVE)!); // The open chat offers it.

    expect(modalAlert).toHaveBeenCalledWith(expect.stringContaining('blocked'));
    expect(screen.getByRole('region', { name: 'Chat' })).toBeVisible();
  });

  it('brings an open window forward without loading it again', async () => {
    const { popup } = stubOpen(`/board/${gameId}/chat`);
    renderAt(<ChatDock />);
    otherWindow()('here');

    await userEvent.click(button('Show the chat window')!); // The window just said it is there.

    expect(popup.focus).toHaveBeenCalled();
    expect(popup.location.replace).not.toHaveBeenCalled();
  });

  it('asks as it loads, and shows no news while the window is there', async () => {
    const say = (message: string) =>
      Chat.insertAsync({ gameId, message, submitted: 1, userId: 'mara', author: 'mara' });
    const view = renderAt(<ChatDock />);
    expect(said).toEqual(['ask']);
    const tell = otherWindow();
    tell('here');

    await say('read over there');
    view.rerender(<ChatDock />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    tell('closed');
    expect(button('Open the chat')).toBeVisible();
    await say('news again');
    view.rerender(<ChatDock />);
    expect(screen.getByRole('status')).toHaveTextContent('news again');
    expect(button('Open the chat, 1 new message')).toBeVisible();
  });

  it('opens when the window puts the chat back', () => {
    renderAt(<ChatDock />);
    const tell = otherWindow();
    tell('here');

    tell('back');

    expect(screen.getByRole('region', { name: 'Chat' })).toBeVisible();
  });

  it('closes the window when the page gets as narrow as a phone', () => {
    const view = renderAt(<ChatDock />);
    const heard = new FakeChannel(`roborally-chat-${gameId}`);
    act(() => heard.postMessage('here'));
    expect(button('Show the chat window')).toBeVisible();
    expect(said).not.toContain('close');

    view.rerender(<ChatDock phone />);

    expect(said.filter((news) => news === 'close')).toHaveLength(1);
    // At once, and also for a tab that cannot close.
    expect(button('Open the chat')).toBeVisible();

    act(() => heard.postMessage('closed'));
    view.rerender(<ChatDock />);
    expect(button('Open the chat')).toBeVisible();
  });

  it('offers no window on a touch screen', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    renderAt(<ChatDock />);

    await userEvent.click(button('Open the chat')!); // The dock starts closed.

    expect(button(MOVE)).toBeNull();
  });
});

describe('/board/:id/chat', () => {
  function open(id = gameId) {
    const router = createMemoryRouter(routes, { initialEntries: [`/board/${id}/chat`] });
    return { router, ...render(<RouterProvider router={router} />) };
  }

  it('is the chat alone, and answers a game page that asks', () => {
    const { unmount } = open();

    expect(screen.getByRole('heading', { name: 'Chat' })).toBeVisible();
    expect(screen.getByPlaceholderText('Enter a message')).toHaveFocus();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(document.title).toBe('Chat · rally');
    expect(said).toEqual(['here']);
    otherWindow()('ask');
    expect(said).toEqual(['here', 'ask', 'here']);

    window.dispatchEvent(new Event('pagehide'));
    expect(said.at(-1)).toBe('closed');
    // Closing, it can still hear a question, and an answer would keep it alive on the board.
    otherWindow()('ask');
    expect(said.at(-1)).toBe('ask');
    unmount();
  });

  it('puts the chat back and closes; a tab that cannot close goes to the board', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    const { router } = open();

    await userEvent.click(screen.getByRole('button', { name: 'Put the chat back in the game' }));

    expect(said).toContain('back');
    expect(close).toHaveBeenCalled();
    expect(router.state.location.pathname).toBe(`/board/${gameId}`);
  });

  it('closes when the game page says so', () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => {});
    open();
    otherWindow()('close');
    expect(close).toHaveBeenCalled();
  });

  describe('when a page of its game goes', () => {
    let close: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      vi.useFakeTimers();
      close = vi.spyOn(window, 'close').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('goes too, at once', () => {
      open();
      otherWindow()('left');
      expect(said.at(-1)).toBe('anyone');
      vi.advanceTimersByTime(LEFT_WAIT_MS);
      expect(close).toHaveBeenCalled();
    });

    it('waits for one that may only load again', () => {
      open();
      const tell = otherWindow();
      tell('unloading');
      vi.advanceTimersByTime(RELOAD_WAIT_MS - 1);
      expect(close).not.toHaveBeenCalled();
      tell('ask');
      vi.advanceTimersByTime(RELOAD_WAIT_MS);
      expect(close).not.toHaveBeenCalled();

      tell('unloading');
      vi.advanceTimersByTime(RELOAD_WAIT_MS);
      expect(close).toHaveBeenCalled();
    });
  });

  it('is one line and a way out for a game that is gone, or a visitor', () => {
    open('no-such-game');
    expect(screen.getByText('This game no longer exists.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close' })).toBeVisible();
    cleanup();

    logout();
    open();
    expect(screen.getByText('Sign in to read this chat.')).toBeVisible();
    expect(said).toEqual([]);
  });
});

describe('/board/:id', () => {
  it('says it is there, answers the chat window, and says when it goes', async () => {
    const router = createMemoryRouter(routes, { initialEntries: [`/board/${gameId}`] });
    render(<RouterProvider router={router} />);
    expect(said).toContain('ask');

    otherWindow()('anyone');
    expect(said.at(-1)).toBe('ask');
    window.dispatchEvent(new Event('pagehide'));
    expect(said.at(-1)).toBe('unloading');

    await act(() => router.navigate('/'));
    expect(said.at(-1)).toBe('left');
  });
});
