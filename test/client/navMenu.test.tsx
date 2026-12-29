// @vitest-environment jsdom
// The page links on a phone: behind one button, and every way that closes them.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from '../../client/views/router.tsx';
import { loginAs, logout, resetFakeCollections, setSettings } from '../setup.js';
import { setSubscriptionsLoading } from '../stubs/react-meteor-data.js';

const ADMIN = { _id: 'admin', emails: [{ address: 'admin@example.com', verified: true }] };

beforeEach(async () => {
  resetFakeCollections();
  setSubscriptionsLoading(false);
  Element.prototype.scrollTo = () => {}; // jsdom has none.
  setSettings({ ADMIN_EMAILS: ['admin@example.com'] });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  await loginAs(ADMIN);
});
afterEach(() => {
  cleanup();
  logout();
  setSettings();
  vi.unstubAllGlobals();
});

async function open(path = '/ranking') {
  const router = createMemoryRouter(routes, { initialEntries: ['/', path], initialIndex: 1 });
  render(<RouterProvider router={router} />);
  // The answer to whether this is an admin comes after a round trip.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return router;
}
const button = () => screen.getByRole('button', { name: 'Pages' });
const link = (name: string) => screen.queryByRole('link', { name });

it('keeps the links behind the button, with the current page marked', async () => {
  await open();
  expect(link('Ranking')).toBeNull();
  expect(button()).toHaveAttribute('aria-expanded', 'false');

  await userEvent.click(button());

  expect(button()).toHaveAttribute('aria-expanded', 'true');
  expect(link('Games')).toHaveAttribute('href', '/');
  expect(link('Ranking')).toHaveAttribute('aria-current', 'page');
  expect(link('Admin')).toHaveAttribute('href', '/admin');
});

it('goes to a page and closes, on the page it is on too', async () => {
  const router = await open();
  for (const path of ['/', '/']) {
    await userEvent.click(button());
    await userEvent.click(link('Games')!); // Just opened.
    expect(router.state.location.pathname).toBe(path);
    expect(link('Games')).toBeNull();
  }
});

it('closes on the button, on a click elsewhere, on Escape and on Back', async () => {
  const router = await open();
  await userEvent.click(button());
  await userEvent.click(button());
  expect(link('Games')).toBeNull();

  await userEvent.click(button());
  await userEvent.click(document.body);
  expect(link('Games')).toBeNull();

  await userEvent.click(button());
  await userEvent.tab();
  await userEvent.keyboard('{Escape}');
  expect(link('Games')).toBeNull();
  expect(button()).toHaveFocus();

  await userEvent.click(button());
  await act(() => router.navigate(-1));
  expect(link('Ranking')).toBeNull();
});

it('is not there for a visitor, who has no pages', async () => {
  logout();
  await open('/');
  expect(screen.queryByRole('button', { name: 'Pages' })).toBeNull();
});
