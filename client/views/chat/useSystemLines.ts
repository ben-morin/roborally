// Whether the reader wants the game's own lines in the chat, kept in this browser. One choice for
// every chat, so the chat's own window and the game's page follow each other.
import { useSyncExternalStore } from 'react';

const KEY = 'chatSystemLines';
const listeners = new Set<() => void>();
// Only for a browser that blocks storage; the choice then lasts for the page.
let unkept: boolean | undefined;

function read(): boolean {
  if (unkept !== undefined) return unkept;
  try {
    return localStorage.getItem(KEY) !== 'hidden';
  } catch {
    return true;
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  // Another window's change; the browser does not send a page its own.
  window.addEventListener('storage', notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', notify);
  };
}

function toggle() {
  const shown = !read();
  try {
    localStorage.setItem(KEY, shown ? 'shown' : 'hidden');
  } catch {
    unkept = shown;
  }
  for (const notify of listeners) notify();
}

export function useSystemLines(): [shown: boolean, toggle: () => void] {
  return [useSyncExternalStore(subscribe, read), toggle];
}
