// The part of the window a phone's keyboard leaves in view, for the full-screen chat.

/**
 * Keeps `--view-top` and `--view-height` on the element, in pixels. An iPhone's keyboard covers
 * the page without making it shorter, so neither `100dvh` nor a resize event knows of it.
 */
export function trackViewport(element: HTMLElement) {
  const view = window.visualViewport;
  // jsdom has none.
  if (!view) return () => {};

  const measure = () => {
    // Times the zoom, or a pinch would resize the chat; zoomed, the offset is where the reader
    // looks, and not the keyboard's doing.
    const top = Math.abs(view.scale - 1) < 0.01 ? view.offsetTop : 0;
    element.style.setProperty('--view-top', `${Math.round(top)}px`);
    element.style.setProperty('--view-height', `${Math.round(view.height * view.scale)}px`);
  };
  measure();
  view.addEventListener('resize', measure);
  view.addEventListener('scroll', measure);
  return () => {
    view.removeEventListener('resize', measure);
    view.removeEventListener('scroll', measure);
  };
}
