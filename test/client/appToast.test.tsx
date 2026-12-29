// @vitest-environment jsdom
// The app's own toast: what shows it, and the three ways it goes.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hideToast, showToast } from '../../client/helper/toast.ts';
import { AppToast } from '../../client/views/layout/AppToast.tsx';
import { TOAST_MS } from '../../client/views/layout/Toast.tsx';

beforeEach(() => {
  vi.useFakeTimers();
  render(<AppToast />);
});
afterEach(() => {
  cleanup();
  hideToast();
  vi.useRealTimers();
});

const show = (text: string) => act(() => showToast(text));
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const status = () => screen.getByRole('status');

it('shows the words, and goes away by itself', () => {
  expect(status()).toBeEmptyDOMElement();

  show('Profile saved');
  pass(TOAST_MS - 1);
  expect(status()).toHaveTextContent('Profile saved');

  pass(1);
  expect(status()).toBeEmptyDOMElement();
});

it('goes on Dismiss', () => {
  show('Profile saved');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  expect(status()).toBeEmptyDOMElement();
});

it('stays under a pointer', () => {
  show('Profile saved');
  const words = screen.getByText('Profile saved');
  fireEvent.mouseEnter(words.parentElement!); // The box around the words.
  pass(TOAST_MS * 2);
  expect(words).toBeVisible();

  fireEvent.mouseLeave(words.parentElement!); // The same box.
  pass(TOAST_MS);
  expect(status()).toBeEmptyDOMElement();
});

it('gives the same words a full time again', () => {
  show('Profile saved');
  pass(TOAST_MS - 1000);
  show('Profile saved');
  pass(TOAST_MS - 1000);
  expect(status()).toHaveTextContent('Profile saved');
  expect(screen.getAllByText('Profile saved')).toHaveLength(1);
});
