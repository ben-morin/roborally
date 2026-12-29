// @vitest-environment jsdom
// The button that leaves or closes the game. modalDialogs is mocked so the handler's own
// decisions are what gets asserted.
import '@testing-library/jest-dom/vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../client/helper/modalDialogs.ts', () => ({
  modalAlert: vi.fn(),
  modalConfirm: vi.fn(async () => true),
}));

import { ExitGame } from '../../client/views/game/ExitGame.tsx';
import { modalAlert, modalConfirm } from '../../client/helper/modalDialogs.ts';
import { GameState } from '../../both/gamestate.ts';
import { insertGame, insertPlayer } from '../helpers/fixtures.js';
import { loginAs, resetFakeCollections } from '../setup.js';
import { navigations_, renderAt, resetRouter, setRoute } from '../helpers/router.tsx';

beforeEach(async () => {
  resetFakeCollections();
  resetRouter();
  await loginAs('me');
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

type Phase = (typeof GameState.PHASE)[keyof typeof GameState.PHASE];

/** A game whose board the caller has open. */
async function openGame({
  gamePhase = GameState.PHASE.PROGRAM,
  started = true,
  seated = false,
  lives = 3,
}: {
  gamePhase?: Phase;
  started?: boolean;
  seated?: boolean;
  lives?: number;
} = {}) {
  // The fixture reads the document straight back, so there is always one.
  const game = (await insertGame({ started, gamePhase }))!;
  if (seated) await insertPlayer(game._id, { userId: 'me', name: 'me', robotId: '0', lives });
  setRoute(`/board/${game._id}`);
  return game;
}

const exitButton = () => screen.queryByRole('button', { name: /game$/ });

describe('ExitGame', () => {
  describe('the leave/close button', () => {
    it('offers a seated player the way out', async () => {
      await openGame({ seated: true });

      renderAt(<ExitGame />);

      expect(exitButton()).toHaveTextContent('Leave game');
      expect(exitButton()).toBeEnabled();
    });

    it('reads Close game once the game has ended', async () => {
      await openGame({ gamePhase: GameState.PHASE.ENDED, seated: true });

      renderAt(<ExitGame />);

      expect(exitButton()).toHaveTextContent('Close game');
      expect(exitButton()).toBeEnabled();
    });

    it('lets an onlooker on the board close it', async () => {
      await openGame({ gamePhase: GameState.PHASE.PLAY });

      renderAt(<ExitGame />);

      expect(exitButton()).toHaveTextContent('Close game');
      expect(exitButton()).toBeEnabled();
    });

    it.each([GameState.PHASE.PLAY, GameState.PHASE.DEAL, GameState.PHASE.RESPAWN])(
      'is disabled during the %s phase',
      async (gamePhase) => {
        await openGame({ gamePhase, seated: true });

        renderAt(<ExitGame />);

        expect(exitButton()).toBeDisabled();
        expect(exitButton()).toHaveAttribute(
          'title',
          'You can only leave during the program phase'
        );
      }
    );

    // `leaveGame` refuses a robot out of lives in every phase, so closing is all that is left,
    // and that is never off.
    it.each([GameState.PHASE.PROGRAM, GameState.PHASE.PLAY])(
      'reads Close game for a seated player out of lives in the %s phase, and is enabled',
      async (gamePhase) => {
        await openGame({ gamePhase, seated: true, lives: 0 });

        renderAt(<ExitGame />);

        expect(exitButton()).toHaveTextContent('Close game');
        expect(exitButton()).toBeEnabled();
        expect(exitButton()).not.toHaveAttribute('title');
      }
    );

    it('is enabled again for a game that has not started', async () => {
      await openGame({ gamePhase: GameState.PHASE.PLAY, started: false, seated: true });

      renderAt(<ExitGame />);

      expect(exitButton()).toBeEnabled();
      expect(exitButton()).not.toHaveAttribute('title');
    });
  });

  describe('leaving', () => {
    it('forfeits after confirmation and returns to the list', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
      const game = await openGame({ seated: true });

      renderAt(<ExitGame />);
      await userEvent.click(exitButton()!);

      expect(modalConfirm).toHaveBeenCalled();
      expect(call).toHaveBeenCalledWith('leaveGame', { gameId: game._id });
      await vi.waitFor(() => expect(navigations_()).toEqual(['/']));
    });

    it('stays put when the confirmation is declined', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
      vi.mocked(modalConfirm).mockResolvedValueOnce(false);
      await openGame({ seated: true });

      renderAt(<ExitGame />);
      await userEvent.click(exitButton()!);

      await vi.waitFor(() => expect(modalConfirm).toHaveBeenCalled());
      expect(call).not.toHaveBeenCalled();
      expect(navigations_()).toEqual([]);
    });

    it('returns to the list anyway when the server refuses the leave', async () => {
      vi.spyOn(Meteor, 'callAsync').mockRejectedValue({ reason: 'Not your game.' });
      await openGame({ seated: true });

      renderAt(<ExitGame />);
      await userEvent.click(exitButton()!);

      await vi.waitFor(() => expect(modalAlert).toHaveBeenCalledWith('Not your game.'));
      // The navigation is recorded by the router on its next render, a tick after the alert.
      await vi.waitFor(() => expect(navigations_()).toEqual(['/']));
    });

    it('just leaves the page for somebody holding no robot', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
      await openGame({ gamePhase: GameState.PHASE.PLAY });

      renderAt(<ExitGame />);
      await userEvent.click(exitButton()!);

      expect(call).not.toHaveBeenCalled();
      expect(modalConfirm).not.toHaveBeenCalled();
      expect(navigations_()).toEqual(['/']);
    });

    it.each([GameState.PHASE.PROGRAM, GameState.PHASE.PLAY])(
      'closes the game without asking for a player out of lives (%s)',
      async (gamePhase) => {
        const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
        await openGame({ gamePhase, seated: true, lives: 0 });

        renderAt(<ExitGame />);
        await userEvent.click(exitButton()!);

        expect(call).not.toHaveBeenCalled();
        expect(modalConfirm).not.toHaveBeenCalled();
        expect(navigations_()).toEqual(['/']);
      }
    );

    it('still asks a player with one life left, and leaves', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
      const game = await openGame({ seated: true, lives: 1 });

      renderAt(<ExitGame />);
      expect(exitButton()).toHaveTextContent('Leave game');
      await userEvent.click(exitButton()!);

      expect(modalConfirm).toHaveBeenCalled();
      expect(call).toHaveBeenCalledWith('leaveGame', { gameId: game._id });
      await vi.waitFor(() => expect(navigations_()).toEqual(['/']));
    });

    it('closes an ended game without asking', async () => {
      const call = vi.spyOn(Meteor, 'callAsync').mockResolvedValue(undefined);
      await openGame({ gamePhase: GameState.PHASE.ENDED, seated: true });

      renderAt(<ExitGame />);
      await userEvent.click(exitButton()!);

      expect(call).not.toHaveBeenCalled();
      expect(modalConfirm).not.toHaveBeenCalled();
      expect(navigations_()).toEqual(['/']);
    });
  });
});
