// @vitest-environment jsdom
// The admin pages on a phone: a picked user or game fills the screen, on a history entry of its
// own, as the board's chat does. On a wide window the details stay in the right column.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { holdPage } from '../../client/helper/holdPage.ts';
import { AdminGames } from '../../client/views/admin/AdminGames.ts';
import { AdminUsers } from '../../client/views/admin/AdminUsers.ts';
import { routes } from '../../client/views/router.tsx';
import { loginAs, logout, resetFakeCollections, setSettings } from '../setup.js';
import { setSubscriptionsLoading } from '../stubs/react-meteor-data.js';

const ADMIN = {
  _id: 'admin',
  profile: { name: 'admin' },
  emails: [{ address: 'admin@example.com', verified: true }],
};

function setPhone(phone: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches: !phone,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(async () => {
  resetFakeCollections();
  setSubscriptionsLoading(false);
  // jsdom has neither scrolling nor the dialog's own methods.
  Element.prototype.scrollTo = () => {};
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  setSettings({ ADMIN_EMAILS: ['admin@example.com'] });
  logout();
  await loginAs(ADMIN);
  await AdminUsers.insertAsync(ADMIN);
  await AdminUsers.insertAsync({ _id: 'ann', profile: { name: 'ann' } });
  await AdminGames.insertAsync({
    _id: 'race',
    name: 'Race',
    userId: 'ann',
    author: 'ann',
    submitted: 1,
    started: true,
    gamePhase: 'program',
    playPhase: 'waiting',
    programRound: 4,
    boardName: 'checkmate',
    min_player: 1,
    max_player: 8,
    timedRounds: false,
    roundSeconds: 30,
    lastStepAt: new Date(),
  });
  setPhone(true);
});
afterEach(() => {
  cleanup();
  setSettings();
  vi.unstubAllGlobals();
});

/** The page, with the ranking behind it in the history. */
async function open(path: string, list: string) {
  const router = createMemoryRouter(routes, { initialEntries: ['/ranking', path] });
  render(<RouterProvider router={router} />);
  await screen.findByRole('heading', { name: list, level: 2 });
  return router;
}
const at = (router: ReturnType<typeof createMemoryRouter>) =>
  router.state.location.pathname + router.state.location.search;
const sheet = (kind: string) => screen.queryByRole('dialog', { name: `The ${kind}` });
const row = (attribute: string) => document.querySelector<HTMLElement>(`[${attribute}]`)!; // Seeded above.

describe.each([
  ['user', '/admin/users', 'Users', 'data-user="ann"', 'ann'],
  ['game', '/admin/games', 'Games', 'data-game="race"', 'race'],
])("a phone's %s", (kind, path, list, attribute, id) => {
  it('is off the page until one is picked, then fills the screen with focus on its X', async () => {
    const router = await open(path, list);
    expect(sheet(kind)).toBeNull();
    expect(screen.queryByText(`Pick a ${kind}`)).toBeNull();

    await userEvent.click(row(attribute));

    expect(at(router)).toBe(`${path}?${kind}=${id}`);
    expect(within(sheet(kind)!).getByRole('heading', { level: 2 })).toBeVisible(); // Just opened.
    expect(screen.getByRole('button', { name: `Close the ${kind}` })).toHaveFocus();
  });

  it('closes on Back, and the list stays', async () => {
    const router = await open(path, list);
    await userEvent.click(row(attribute));

    await act(() => router.navigate(-1));

    expect(sheet(kind)).toBeNull();
    expect(at(router)).toBe(path);
  });

  it('closes on its X; a second tap does not leave the page', async () => {
    const router = await open(path, list);
    await userEvent.click(row(attribute));

    const button = screen.getByRole('button', { name: `Close the ${kind}` });
    act(() => {
      button.click();
      button.click();
    });

    await waitFor(() => expect(sheet(kind)).toBeNull());
    expect(at(router)).toBe(path);
    await act(() => router.navigate(-1));
    expect(at(router)).toBe('/ranking');
  });

  it('opens from a shared link, and closes to the list', async () => {
    const router = await open(`${path}?${kind}=${id}`, list);
    expect(sheet(kind)).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: `Close the ${kind}` }));

    await waitFor(() => expect(sheet(kind)).toBeNull());
    expect(at(router)).toBe(path);
  });

  it('says so when it is gone, and not while it loads', async () => {
    await open(`${path}?${kind}=nobody`, list);
    expect(sheet(kind)).toHaveTextContent(`This ${kind} is not here any more.`);

    cleanup();
    setSubscriptionsLoading(true);
    await open(`${path}?${kind}=nobody`, list);
    expect(sheet(kind)).toHaveTextContent('Loading…');
  });

  it('stays in the right column on a wide window, and Back leaves the page', async () => {
    setPhone(false);
    const router = await open(path, list);
    expect(screen.getByText(`Pick a ${kind}`)).toBeVisible();

    await userEvent.click(row(attribute));

    expect(sheet(kind)).toBeNull();
    expect(document.querySelector('.right-panel')).toHaveTextContent(new RegExp(kind, 'i'));
    await act(() => router.navigate(-1));
    expect(at(router)).toBe('/ranking');
  });

  it('closes on the X in the right column, with focus back on its row', async () => {
    setPhone(false);
    const router = await open(path, list);
    expect(screen.queryByRole('button', { name: `Close the ${kind}` })).toBeNull();
    await userEvent.click(row(attribute));

    await userEvent.click(screen.getByRole('button', { name: `Close the ${kind}` }));

    expect(await screen.findByText(`Pick a ${kind}`)).toBeVisible();
    expect(at(router)).toBe(path);
    expect(row(attribute)).toHaveFocus();
    await act(() => router.navigate(-1));
    expect(at(router)).toBe('/ranking');
  });
});

it("opens a phone's Add user form in the sheet, and Cancel closes it", async () => {
  const router = await open('/admin/users', 'Users');
  await userEvent.click(screen.getByRole('button', { name: 'Add user' }));
  const form = within(sheet('user')!).getByRole('form', { name: 'Add user' }); // Just opened.

  await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));

  await waitFor(() => expect(sheet('user')).toBeNull());
  expect(at(router)).toBe('/admin/users');
});

it('lets a finger scroll the details in the sheet', () => {
  const layer = document.createElement('div');
  layer.innerHTML = '<div class="sheet-body"><p></p></div>';
  const body = layer.firstElementChild!; // Written just above.
  Object.defineProperties(body, {
    clientHeight: { get: () => 300 },
    scrollHeight: { get: () => 1000 },
  });
  const release = holdPage(layer);
  const touch = (type: string, clientY: number) =>
    Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches: [{ clientY }] });

  body.firstElementChild!.dispatchEvent(touch('touchstart', 100)); // Written just above.
  const move = touch('touchmove', 50);
  body.firstElementChild!.dispatchEvent(move);

  expect(move.defaultPrevented).toBe(false);
  release();
});
