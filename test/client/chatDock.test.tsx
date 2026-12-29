// @vitest-environment jsdom
// The board page's corner chat: opening, closing, and where the focus goes.
import '@testing-library/jest-dom/vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatDock } from '../../client/views/chat/ChatDock.tsx';
import { GameState } from '../../both/gamestate.ts';
import { insertGame } from '../helpers/fixtures.js';
import { renderAt, resetRouter, setRoute } from '../helpers/router.tsx';
import { loginAs, resetFakeCollections } from '../setup.js';

beforeEach(async () => {
  resetFakeCollections();
  resetRouter();
  // jsdom implements no scrolling.
  Element.prototype.scrollTo = () => {};
  await loginAs('me');
});
afterEach(cleanup);

const openButton = () => screen.queryByRole('button', { name: 'Open the chat' });
const field = () => screen.queryByPlaceholderText('Enter a message');

describe('ChatDock', () => {
  it('starts as the button alone', () => {
    renderAt(<ChatDock />);

    expect(openButton()).toHaveAttribute('aria-expanded', 'false');
    expect(field()).not.toBeVisible();
    expect(screen.queryByRole('region', { name: 'Chat' })).toBeNull();
  });

  it('opens on the message field, with the button gone', async () => {
    renderAt(<ChatDock />);

    await userEvent.click(openButton()!); // The dock starts closed.

    expect(screen.getByRole('region', { name: 'Chat' })).toBeVisible();
    expect(field()).toHaveFocus();
    expect(openButton()).toBeNull();
  });

  it.each([
    [
      'its close button',
      () => userEvent.click(screen.getByRole('button', { name: 'Close the chat' })),
    ],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('closes with %s, gives the focus back and keeps the draft', async (_name, close) => {
    renderAt(<ChatDock />);
    await userEvent.click(openButton()!); // The dock starts closed.
    await userEvent.type(field()!, 'half a th'); // The chat is open, so its field is there.

    await close();

    expect(field()).not.toBeVisible();
    expect(openButton()).toHaveFocus();
    await userEvent.click(openButton()!); // Closed again just above.
    expect(field()).toHaveValue('half a th');
  });

  it('opens on its close button once the chat has closed for good', async () => {
    const game = (await insertGame({
      started: true,
      gamePhase: GameState.PHASE.ENDED,
      stopped: 1000,
    }))!; // The fixture reads the document straight back.
    setRoute(`/board/${game._id}`);
    renderAt(<ChatDock />);

    await userEvent.click(openButton()!); // The dock starts closed.

    expect(field()).toBeNull();
    expect(screen.getByRole('button', { name: 'Close the chat' })).toHaveFocus();
  });
});
