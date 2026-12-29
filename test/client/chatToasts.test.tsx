// @vitest-environment jsdom
// The corner chat's news: the toasts and the count on the button.
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatDock } from '../../client/views/chat/ChatDock.tsx';
import { TOAST_MS } from '../../client/views/layout/Toast.tsx';
import { Chat } from '../../collections/chat.ts';
import { insertGame, insertPlayer } from '../helpers/fixtures.js';
import { renderAt, resetRouter, setRoute } from '../helpers/router.tsx';
import { loginAs, resetFakeCollections } from '../setup.js';
import { setSubscriptionsLoading } from '../stubs/react-meteor-data.js';

let gameId: string;
let view: ReturnType<typeof renderAt>;

beforeEach(async () => {
  resetFakeCollections();
  resetRouter();
  setSubscriptionsLoading(false);
  // jsdom implements no scrolling.
  Element.prototype.scrollTo = () => {};
  await loginAs('me');
  gameId = (await insertGame({ started: true }))!._id; // The fixture reads it straight back.
  setRoute(`/board/${gameId}`);
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  setSubscriptionsLoading(false);
});

// The stubbed hooks read once a render, so news is an insert and a render.
const refresh = () => view.rerender(<ChatDock />);
async function say(message: string, author: string | undefined = 'mara') {
  await Chat.insertAsync({ gameId, message, submitted: Date.now(), userId: author, author });
}
async function hear(message: string, author?: string) {
  await say(message, author);
  refresh();
}
const toasts = () => screen.getByRole('status');
const button = () => screen.getByRole('button', { name: /^Open the chat/ });
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const toastOf = (text: string) => within(toasts()).getByText(text).closest('div')!; // The toast's box.

describe('a new line while the chat is closed', () => {
  it('says nothing of the lines that were there when the room landed', async () => {
    await say('old news');
    setSubscriptionsLoading(true);
    view = renderAt(<ChatDock />);
    setSubscriptionsLoading(false);
    refresh();

    expect(toasts()).toBeEmptyDOMElement();
    expect(button()).toHaveAccessibleName('Open the chat');
  });

  it("shows a player's line and counts it, but no system line and not the reader's own", async () => {
    view = renderAt(<ChatDock />);

    await hear('nice shove');
    await hear('mine', 'me');
    await Chat.insertAsync({ gameId, message: 'mara was hit', submitted: 1 });
    refresh();

    expect(toasts()).toHaveTextContent('nice shove');
    expect(toasts()).not.toHaveTextContent('mine');
    expect(toasts()).not.toHaveTextContent('mara was hit');
    expect(button()).toHaveAccessibleName('Open the chat, 1 new message');
    expect(button()).toHaveTextContent('1');
  });

  it("draws the writer's robot, and none for a writer without one", async () => {
    await insertPlayer(gameId, { userId: 'mara', name: 'mara', robotId: '2' });
    view = renderAt(<ChatDock />);

    await hear('from a robot');
    await hear('from the stands', 'otis');

    expect(toastOf('from a robot').querySelector('img')).toHaveAttribute(
      'src',
      '/robots/plow/robot_2.svg'
    );
    expect(toastOf('from the stands').querySelector('img')).toBeNull();
  });

  it('goes after its time, and leaves the count', async () => {
    view = renderAt(<ChatDock />);
    await hear('nice shove');

    // A render halfway does not start the time again.
    pass(TOAST_MS - 1000);
    refresh();
    expect(toasts()).toHaveTextContent('nice shove');
    pass(1000);

    expect(toasts()).toBeEmptyDOMElement();
    expect(button()).toHaveAccessibleName('Open the chat, 1 new message');
  });

  it("goes after the reader's own time", async () => {
    await Meteor.users.updateAsync('me', { $set: { chatToastSeconds: 2 } });
    view = renderAt(<ChatDock />);
    await hear('nice shove');

    pass(1999);
    expect(toasts()).toHaveTextContent('nice shove');
    pass(1);
    expect(toasts()).toBeEmptyDOMElement();
  });

  it('only counts with the pop-ups off, and shows no old line once they are on', async () => {
    await Meteor.users.updateAsync('me', { $set: { chatToastSeconds: 0 } });
    view = renderAt(<ChatDock />);
    await hear('nice shove');
    expect(toasts()).toBeEmptyDOMElement();
    expect(button()).toHaveAccessibleName('Open the chat, 1 new message');

    await Meteor.users.updateAsync('me', { $set: { chatToastSeconds: 4 } });
    refresh();
    expect(toasts()).toBeEmptyDOMElement();
    await hear('and another');
    expect(toasts()).toHaveTextContent('and another');
    expect(toasts()).not.toHaveTextContent('nice shove');
  });

  it('stays while the mouse or the focus is on it', async () => {
    view = renderAt(<ChatDock />);
    await hear('nice shove');

    fireEvent.mouseEnter(toastOf('nice shove'));
    pass(TOAST_MS * 2);
    expect(toasts()).toHaveTextContent('nice shove');

    fireEvent.mouseLeave(toastOf('nice shove'));
    act(() => within(toasts()).getByRole('button', { name: 'Dismiss' }).focus());
    pass(TOAST_MS * 2);
    expect(toasts()).toHaveTextContent('nice shove');

    act(() => within(toasts()).getByRole('button', { name: 'Dismiss' }).blur());
    pass(TOAST_MS);
    expect(toasts()).toBeEmptyDOMElement();
  });

  it('shows the newest three, and an older one never comes back', async () => {
    view = renderAt(<ChatDock />);
    for (const n of [1, 2, 3, 4]) await hear(`line ${n}`);

    expect(toasts()).not.toHaveTextContent('line 1');
    expect(within(toasts()).getAllByRole('button', { name: 'Dismiss' })).toHaveLength(3);

    fireEvent.click(within(toastOf('line 4')).getByRole('button', { name: 'Dismiss' }));

    expect(toasts()).not.toHaveTextContent('line 4');
    expect(toasts()).not.toHaveTextContent('line 1');
    expect(button()).toHaveFocus();
    expect(button()).toHaveAccessibleName('Open the chat, 4 new messages');
  });

  it('shows the newest one alone on a phone, and an older one never comes back', async () => {
    view = renderAt(<ChatDock phone />);
    for (const n of [1, 2]) {
      await say(`line ${n}`);
      view.rerender(<ChatDock phone />);
    }

    expect(toasts()).toHaveTextContent('line 2');
    expect(toasts()).not.toHaveTextContent('line 1');

    fireEvent.click(within(toasts()).getByRole('button', { name: 'Dismiss' }));

    expect(toasts()).toBeEmptyDOMElement();
    expect(button()).toHaveAccessibleName('Open the chat, 2 new messages');
  });

  it('counts past nine as 9+', async () => {
    view = renderAt(<ChatDock />);
    for (let n = 0; n < 10; n++) await say(`line ${n}`);
    refresh();

    expect(button()).toHaveTextContent('9+');
    expect(button()).toHaveAccessibleName('Open the chat, 10 new messages');
  });

  it('opens the chat on a click, which clears the count for good', async () => {
    view = renderAt(<ChatDock />);
    await hear('nice shove');

    fireEvent.click(within(toasts()).getByRole('button', { name: /nice shove/ }));
    expect(screen.getByRole('region', { name: 'Chat' })).toBeVisible();
    expect(toasts()).toBeEmptyDOMElement();

    // A line read in the open chat is no news either.
    await hear('and another');
    expect(toasts()).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole('button', { name: 'Close the chat' }));

    expect(toasts()).toBeEmptyDOMElement();
    expect(button()).toHaveAccessibleName('Open the chat');
  });
});
