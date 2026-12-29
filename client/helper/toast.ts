// A short message that goes away by itself, for an answer that needs no reply. `modalAlert` is
// for one that does. A small store, as that one's: `AppToast` in the layout draws it.

export interface ToastMessage {
  id: number;
  text: string;
}

let current: ToastMessage | null = null;
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: ToastMessage | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

/** Show `text` for a moment, in place of the one on screen. */
export function showToast(text: string) {
  // A new id each time, so that the same words again get their full time.
  lastId += 1;
  set({ id: lastId, text });
}

export function hideToast() {
  set(null);
}

export function currentToast() {
  return current;
}

export function subscribeToast(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
