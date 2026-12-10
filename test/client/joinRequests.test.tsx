// @vitest-environment jsdom
// The owner's join request strip: who sees it and when, one row per waiting request, what
// each button sends, and the switch that rides on every answer. modalDialogs is mocked so a
// refusal's message is what gets asserted.
import '@testing-library/jest-dom/vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../client/helper/modalDialogs.ts', () => ({
  modalAlert: vi.fn(),
  modalConfirm: vi.fn(async () => true),
}));

import { JoinRequests } from '../../client/views/game/JoinRequests.tsx';
import { modalAlert } from '../../client/helper/modalDialogs.ts';
import { GameState } from '../../both/gamestate.ts';
// Aliased: the component has the collection's name.
import {
  JOIN_REQUEST_STATUS,
  JoinRequests as JoinRequestRows,
  joinRequestId,
} from '../../collections/joinRequests.ts';
import { insertGame } from '../helpers/fixtures.js';
import { loginAs, logout, resetFakeCollections } from '../setup.js';
import { renderAt, resetRouter, setRoute } from '../helpers/router.tsx';

beforeEach(async () => {
  resetFakeCollections();
  resetRouter();
  await loginAs('me');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

/** A running game the caller owns unless told otherwise, with the board page routed. */
async function openGame(overrides: Record<string, unknown> = {}) {
  // The fixture reads the document straight back, so there is always one.
  const game = (await insertGame({ userId: 'me', author: 'me', ...overrides }))!;
  setRoute(`/board/${game._id}`);
  return game;
}

async function ask(
  gameId: string,
  userId: string,
  askedAt: number,
  status: string = JOIN_REQUEST_STATUS.PENDING
) {
  await JoinRequestRows.insertAsync({
    _id: joinRequestId(gameId, userId),
    gameId,
    userId,
    name: userId,
    status,
    askedAt,
    answeredAt: status === JOIN_REQUEST_STATUS.PENDING ? null : askedAt + 1,
  });
}

const strip = () => screen.queryByText(/^Join requests/);
const rows = () => [...document.querySelectorAll('li')].map((li) => li.firstChild?.textContent);
const theSwitch = () => screen.getByRole('switch', { name: 'Disable join requests' });

describe('who sees the strip', () => {
  it('shows it to the owner while a request waits', async () => {
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);

    renderAt(<JoinRequests />);

    expect(strip()).toHaveTextContent('Join requests · 1');
  });

  it('hides it from everybody but the owner', async () => {
    const game = await openGame({ userId: 'them', author: 'them' });
    // The publication sends a guest's panel the waiting rows too.
    await ask(game._id, 'trundle', 1000);

    const { container } = renderAt(<JoinRequests />);

    expect(container).toBeEmptyDOMElement();
  });

  it('hides it from a logged-out reader', async () => {
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    logout();

    const { container } = renderAt(<JoinRequests />);

    expect(container).toBeEmptyDOMElement();
  });

  it('hides it while no request waits', async () => {
    const game = await openGame();
    await ask(game._id, 'trundle', 1000, JOIN_REQUEST_STATUS.APPROVED);
    await ask(game._id, 'zoombot', 2000, JOIN_REQUEST_STATUS.DENIED);
    await ask(game._id, 'hulk_x90', 3000, JOIN_REQUEST_STATUS.DISMISSED);
    await ask(game._id, 'twonky', 3500, JOIN_REQUEST_STATUS.LEFT);
    // The fixture reads the document straight back, so there is always one.
    const other = (await insertGame({ userId: 'me', author: 'me' }))!;
    await ask(other._id, 'spinbot', 4000);

    const { container } = renderAt(<JoinRequests />);

    expect(container).toBeEmptyDOMElement();
  });

  // After the end the server refuses both buttons.
  it('hides it once the game has ended', async () => {
    const game = await openGame({ gamePhase: GameState.PHASE.ENDED });
    await ask(game._id, 'trundle', 1000);

    const { container } = renderAt(<JoinRequests />);

    expect(container).toBeEmptyDOMElement();
  });

  it('hides it before the start', async () => {
    const game = await openGame({ started: false, gamePhase: GameState.PHASE.IDLE });
    await ask(game._id, 'trundle', 1000);

    const { container } = renderAt(<JoinRequests />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe('the strip', () => {
  it('has one row per waiting request, oldest first, and nothing else', async () => {
    const game = await openGame();
    await ask(game._id, 'zoombot', 2000);
    await ask(game._id, 'hulk_x90', 3000);
    await ask(game._id, 'trundle', 1000);
    await ask(game._id, 'spinbot', 1500, JOIN_REQUEST_STATUS.DENIED);

    renderAt(<JoinRequests />);

    expect(strip()).toHaveTextContent('Join requests · 3');
    expect(rows()).toEqual(['trundle', 'zoombot', 'hulk_x90']);
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Deny trundle',
      'Approve trundle',
      'Deny zoombot',
      'Approve zoombot',
      'Deny hulk_x90',
      'Approve hulk_x90',
    ]);
  });

  it("names the account's current name, on the row and in the buttons' labels", async () => {
    await Meteor.users.insertAsync({ _id: 'trundle', profile: { name: 'Trundle2' } });
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);

    renderAt(<JoinRequests />);

    expect(rows()).toEqual(['Trundle2']);
    expect(screen.getByRole('button', { name: 'Approve Trundle2' })).toBeVisible();
  });

  it('is its own polite live panel, and takes no focus', async () => {
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);

    renderAt(<JoinRequests />);

    const panel = screen.getByText(/^Join requests/).closest('section');
    expect(panel).toHaveClass('panel', 'border-teal');
    expect(panel).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});

describe('the answers', () => {
  it.each([
    ['Approve', true],
    ['Deny', false],
  ])('%s sends the answer for that guest, the switch off', async (verb, approve) => {
    const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    await ask(game._id, 'zoombot', 2000);
    renderAt(<JoinRequests />);

    await userEvent.click(screen.getByRole('button', { name: `${verb} zoombot` }));

    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith('answerJoinRequest', {
      gameId: game._id,
      userId: 'zoombot',
      approve,
      stopRequests: false,
    });
  });

  it('starts with the switch off', async () => {
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);

    renderAt(<JoinRequests />);

    expect(theSwitch()).not.toBeChecked();
  });

  // The board page keeps the component mounted while the strip is away, and a request that
  // arrives later must not find the switch already on.
  it('puts the switch back to off once no request waits', async () => {
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    const { rerender } = renderAt(<JoinRequests />);
    await userEvent.click(screen.getByText('Disable join requests'));
    expect(theSwitch()).toBeChecked();

    await JoinRequestRows.removeAsync(joinRequestId(game._id, 'trundle'));
    rerender(<JoinRequests />);
    expect(strip()).not.toBeInTheDocument();
    await ask(game._id, 'zoombot', 2000);
    rerender(<JoinRequests />);

    expect(strip()).toHaveTextContent('Join requests · 1');
    expect(theSwitch()).not.toBeChecked();
  });

  it('sends the switch on after a click on its words', async () => {
    const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    await ask(game._id, 'zoombot', 2000);
    renderAt(<JoinRequests />);

    await userEvent.click(screen.getByText('Disable join requests'));
    expect(theSwitch()).toBeChecked();
    // Every answer carries it, not only the last: the server decides which one counts.
    await userEvent.click(screen.getByRole('button', { name: 'Deny trundle' }));
    await userEvent.click(screen.getByRole('button', { name: 'Approve zoombot' }));

    expect(call.mock.calls).toEqual([
      [
        'answerJoinRequest',
        { gameId: game._id, userId: 'trundle', approve: false, stopRequests: true },
      ],
      [
        'answerJoinRequest',
        { gameId: game._id, userId: 'zoombot', approve: true, stopRequests: true },
      ],
    ]);
  });

  it('sends the switch on after Space, and off again after a second press', async () => {
    const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    renderAt(<JoinRequests />);
    theSwitch().focus();

    await userEvent.keyboard(' ');
    expect(theSwitch()).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Approve trundle' }));
    expect(call).toHaveBeenLastCalledWith('answerJoinRequest', {
      gameId: game._id,
      userId: 'trundle',
      approve: true,
      stopRequests: true,
    });

    theSwitch().focus();
    await userEvent.keyboard(' ');
    expect(theSwitch()).not.toBeChecked();
    // The row's buttons are off until the first answer is back.
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'Approve trundle' })).toBeEnabled()
    );
    await userEvent.click(screen.getByRole('button', { name: 'Approve trundle' }));
    expect(call).toHaveBeenLastCalledWith('answerJoinRequest', {
      gameId: game._id,
      userId: 'trundle',
      approve: true,
      stopRequests: false,
    });
  });

  it('shows a refusal as the server worded it', async () => {
    vi.spyOn(Meteor, 'callAsync').mockRejectedValue({ reason: 'Game is full.' });
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    renderAt(<JoinRequests />);

    await userEvent.click(screen.getByRole('button', { name: 'Approve trundle' }));

    await vi.waitFor(() => expect(modalAlert).toHaveBeenCalledWith('Game is full.'));
  });

  // The server writes a double click once and refuses the second, which would be a dialog.
  it("turns a row's two buttons off until its answer is back, and no other row's", async () => {
    let settle = () => {};
    const waiting = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const call = vi.spyOn(Meteor, 'callAsync').mockReturnValue(waiting);
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    await ask(game._id, 'zoombot', 2000);
    renderAt(<JoinRequests />);
    const approve = screen.getByRole('button', { name: 'Approve trundle' });
    const deny = screen.getByRole('button', { name: 'Deny trundle' });

    await userEvent.click(approve);
    await vi.waitFor(() => {
      expect(approve).toBeDisabled();
      expect(deny).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: 'Approve zoombot' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Deny zoombot' })).toBeEnabled();
    await userEvent.click(approve);
    await userEvent.click(deny);
    expect(call).toHaveBeenCalledTimes(1);

    settle();
    await vi.waitFor(() => {
      expect(approve).toBeEnabled();
      expect(deny).toBeEnabled();
    });
  });

  it('turns them on again after a refusal', async () => {
    vi.spyOn(Meteor, 'callAsync').mockRejectedValue({ reason: 'Game is full.' });
    const game = await openGame();
    await ask(game._id, 'trundle', 1000);
    renderAt(<JoinRequests />);
    const approve = screen.getByRole('button', { name: 'Approve trundle' });

    await userEvent.click(approve);

    await vi.waitFor(() => {
      expect(modalAlert).toHaveBeenCalledWith('Game is full.');
      expect(approve).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Deny trundle' })).toBeEnabled();
    });
  });
});
