// Whether a CSS media query matches, rendering again when the answer changes.
import { useCallback, useSyncExternalStore } from 'react';

// jsdom has no `matchMedia`; the tests see the desktop.
const supported = () => typeof window.matchMedia === 'function';

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (!supported()) return () => {};
      const list = window.matchMedia(query);
      list.addEventListener('change', notify);
      return () => list.removeEventListener('change', notify);
    },
    [query]
  );
  return useSyncExternalStore(subscribe, () => !supported() || window.matchMedia(query).matches);
}
