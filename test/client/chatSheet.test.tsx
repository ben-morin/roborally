// @vitest-environment jsdom
// The board page's chat on a phone: a full screen that stands on a history entry of its own.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { holdPage } from '../../client/helper/holdPage.ts';
import { trackViewport } from '../../client/helper/trackViewport.ts';
import { ChatDock } from '../../client/views/chat/ChatDock.tsx';
import { routes } from '../../client/views/router.tsx';
import { Chat } from '../../collections/chat.ts';
import { Games } from '../../collections/games.ts';
import { insertGame } from '../helpers/fixtures.js';
import { loginAs, resetFakeCollections } from '../setup.js';

let gameId: string;
beforeEach(async () => {
  resetFakeCollections();
  // jsdom has neither scrolling nor the dialog's own methods.
  Element.prototype.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  await loginAs('me');
  gameId = (await insertGame({ started: true }))!._id; // The fixture reads it straight back.
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The dock on its board, with the game list behind it in the history. */
function openDock(phone = true) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>the list</p> },
      { path: '/board/:_id', element: <ChatDock phone={phone} /> },
    ],
    { initialEntries: ['/', `/board/${gameId}`] }
  );
  render(<RouterProvider router={router} />);
  return router;
}
const sheet = () => screen.queryByRole('dialog', { name: 'Chat' });
const openIt = () => userEvent.click(screen.getByRole('button', { name: /^Open the chat/ }));
const closeIt = () => screen.getByRole('button', { name: 'Close the chat' });

describe("a phone's chat", () => {
  it('fills the screen, with no window to move to and no keyboard at once', async () => {
    openDock();
    expect(sheet()).toBeNull();

    await openIt();

    expect(sheet()).toBeVisible();
    expect(closeIt()).toHaveFocus();
    expect(screen.queryByRole('button', { name: /own window/ })).toBeNull();
  });

  it('closes on Back, and the board stays', async () => {
    const router = openDock();
    await openIt();

    await act(() => router.navigate(-1));

    expect(sheet()).toBeNull();
    expect(router.state.location.pathname).toBe(`/board/${gameId}`);
    expect(screen.getByRole('button', { name: 'Open the chat' })).toHaveFocus();
  });

  it('closes on its button; a second tap does not leave the board', async () => {
    const router = openDock();
    await openIt();

    const button = closeIt();
    act(() => {
      button.click();
      button.click();
    });

    await waitFor(() => expect(sheet()).toBeNull());
    expect(router.state.location.pathname).toBe(`/board/${gameId}`);
    // Nothing of the chat is left in the history.
    await act(() => router.navigate(-1));
    expect(screen.getByText('the list')).toBeVisible();
  });

  it("goes back on the browser's own cancel, in place of the browser's close", async () => {
    openDock();
    await openIt();

    const cancel = new Event('cancel', { cancelable: true });
    act(() => {
      sheet()!.dispatchEvent(cancel); // Opened just above.
    });

    expect(cancel.defaultPrevented).toBe(true);
    await waitFor(() => expect(sheet()).toBeNull());
  });

  it('counts a new line on the button and shows it, and a tap on it opens the chat', async () => {
    const router = openDock();
    await Chat.insertAsync({ gameId, message: 'hi', submitted: 1, userId: 'ann', author: 'ann' });
    await act(() => router.revalidate());

    expect(screen.getByRole('button', { name: 'Open the chat, 1 new message' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /hi$/ }));
    expect(sheet()).toBeVisible();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('leaves nothing of the board in the history when its game goes', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const router = createMemoryRouter(routes, { initialEntries: ['/ranking', `/board/${gameId}`] });
    render(<RouterProvider router={router} />);
    await openIt();

    await Games.removeAsync(gameId);
    await act(() => router.revalidate());

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/ranking');
  });
});

describe('the list, when the keyboard makes it shorter', () => {
  it('stays at its end, unless the reader had scrolled up', async () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    openDock();
    await openIt();
    const list = document.querySelector('.messages')!; // The open chat has one.
    const at = { clientHeight: 600, scrollHeight: 1000, scrollTop: 400 };
    for (const key of ['clientHeight', 'scrollHeight', 'scrollTop'] as const) {
      Object.defineProperty(list, key, { get: () => at[key] });
    }
    const moved = vi.spyOn(list, 'scrollTo').mockImplementation(() => {});
    resized();
    moved.mockClear();

    // An iPhone may report a scroll between the list's new height and the observer's word of it.
    at.clientHeight = 300;
    list.dispatchEvent(new Event('scroll'));
    resized();
    expect(moved).toHaveBeenCalledWith({ top: 1000, behavior: 'instant' });

    moved.mockClear();
    at.scrollTop = 100;
    list.dispatchEvent(new Event('scroll'));
    at.clientHeight = 200;
    resized();
    expect(moved).not.toHaveBeenCalled();
  });
});

describe('holdPage', () => {
  /** A drag from y 100 to `y` on the element, and whether the page was kept from it. */
  function drag(target: Element, y: number, fingers = 1) {
    const touch = (type: string, clientY: number) =>
      Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
        touches: Array.from({ length: fingers }, () => ({ clientY })),
      });
    target.dispatchEvent(touch('touchstart', 100));
    const move = touch('touchmove', y);
    target.dispatchEvent(move);
    return move.defaultPrevented;
  }

  it('lets a drag scroll the list, and never the page behind', () => {
    const layer = document.createElement('div');
    layer.innerHTML = '<h3></h3><div class="messages"><p></p></div>';
    const [heading, list, line] = ['h3', '.messages', 'p'].map((s) => layer.querySelector(s)!); // Written just above.
    const at = { clientHeight: 300, scrollHeight: 1000, scrollTop: 350 };
    for (const key of ['clientHeight', 'scrollHeight', 'scrollTop'] as const) {
      Object.defineProperty(list, key, { get: () => at[key] });
    }
    const release = holdPage(layer);

    expect(drag(heading!, 50)).toBe(true);
    expect([drag(line!, 50), drag(line!, 150)]).toEqual([false, false]);

    at.scrollTop = 700; // The end: only back up.
    expect([drag(line!, 50), drag(line!, 150)]).toEqual([true, false]);
    at.scrollTop = 0; // The start: only down.
    expect([drag(line!, 50), drag(line!, 150)]).toEqual([false, true]);
    at.scrollHeight = 300; // Too short to scroll.
    expect([drag(line!, 50), drag(line!, 150)]).toEqual([true, true]);

    expect(drag(heading!, 50, 2)).toBe(false);

    // In a body that scrolls too, that one takes over where the list has no room.
    const around = { clientHeight: 300, scrollHeight: 1000, scrollTop: 700 };
    layer.className = 'sheet-body';
    const sheet = document.createElement('div');
    sheet.append(layer);
    for (const key of ['clientHeight', 'scrollHeight', 'scrollTop'] as const) {
      Object.defineProperty(layer, key, { get: () => around[key] });
    }
    expect([drag(line!, 50), drag(line!, 150)]).toEqual([true, false]);
    release();
    expect(drag(heading!, 50)).toBe(false);
  });
});

describe('trackViewport', () => {
  it('keeps the part of the window over the keyboard on the element', () => {
    const view = Object.assign(new EventTarget(), { offsetTop: 0, height: 800, scale: 1 });
    vi.stubGlobal('visualViewport', view);
    const element = document.createElement('div');
    const at = () => [
      element.style.getPropertyValue('--view-top'),
      element.style.getPropertyValue('--view-height'),
    ];

    const stop = trackViewport(element);
    expect(at()).toEqual(['0px', '800px']);
    Object.assign(view, { offsetTop: 60, height: 450 });
    view.dispatchEvent(new Event('resize'));
    expect(at()).toEqual(['60px', '450px']);

    // A pinch, with the same keyboard up.
    Object.assign(view, { offsetTop: 200, height: 225, scale: 2 });
    view.dispatchEvent(new Event('resize'));
    expect(at()).toEqual(['0px', '450px']);

    stop();
    view.height = 800;
    view.dispatchEvent(new Event('resize'));
    expect(at()).toEqual(['0px', '450px']);
  });
});
