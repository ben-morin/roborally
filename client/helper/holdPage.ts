// Keeps a finger on a full-screen layer from scrolling the page behind it.

const SCROLLS = '.messages, .sheet-body';

function hasRoom(list: Element, down: number) {
  const room = down > 0 ? list.scrollTop : list.scrollHeight - list.clientHeight - list.scrollTop;
  // Under a pixel is the end: a zoomed page scrolls in fractions.
  return room >= 1;
}

/**
 * Lets a drag on `element` scroll the `.messages` list or the `.sheet-body` in it and nothing
 * else: the list first, and the body around it once the list is at its end. With its keyboard
 * up, an iPhone scrolls the page whatever `overflow: hidden` on it says.
 */
export function holdPage(element: HTMLElement) {
  let lastY = 0;

  const onStart = (event: TouchEvent) => {
    lastY = event.touches[0]?.clientY ?? 0;
  };
  const onMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    // Two fingers are a zoom, and that stays the reader's.
    if (!touch || event.touches.length > 1) return;
    const down = touch.clientY - lastY;
    lastY = touch.clientY;

    let list = event.target instanceof Element ? event.target.closest(SCROLLS) : null;
    while (list && !hasRoom(list, down)) list = list.parentElement?.closest(SCROLLS) ?? null;
    if (!list && event.cancelable) event.preventDefault();
  };

  element.addEventListener('touchstart', onStart, { passive: true });
  // Not passive, or the browser ignores `preventDefault`; React's own `onTouchMove` is.
  element.addEventListener('touchmove', onMove, { passive: false });
  return () => {
    element.removeEventListener('touchstart', onStart);
    element.removeEventListener('touchmove', onMove);
  };
}
