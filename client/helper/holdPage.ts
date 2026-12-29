// Keeps a finger on a full-screen layer from scrolling the page behind it.

/**
 * Lets a drag on `element` scroll the `.messages` list or the `.sheet-body` in it and nothing else. With its keyboard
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

    const list =
      event.target instanceof Element ? event.target.closest('.messages, .sheet-body') : null;
    const room = list
      ? down > 0
        ? list.scrollTop
        : list.scrollHeight - list.clientHeight - list.scrollTop
      : 0;
    // Under a pixel is the end: a zoomed page scrolls in fractions.
    if (room < 1 && event.cancelable) event.preventDefault();
  };

  element.addEventListener('touchstart', onStart, { passive: true });
  // Not passive, or the browser ignores `preventDefault`; React's own `onTouchMove` is.
  element.addEventListener('touchmove', onMove, { passive: false });
  return () => {
    element.removeEventListener('touchstart', onStart);
    element.removeEventListener('touchmove', onMove);
  };
}
