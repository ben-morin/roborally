// How much of the page's footer is on screen, for the board page's right column and the
// chat's button to end over it.

/**
 * A ref for the page: keeps `--foot` on it, the height in pixels of the footer in view.
 * tailwind.css sizes the right column by it.
 */
export function trackFooter(page: HTMLElement | null) {
  // React's type allows a null, though a ref that returns its cleanup is never called with one.
  if (!page) return;
  const measure = () => {
    const footer = document.querySelector('footer');
    if (!footer) return;
    const { top, height } = footer.getBoundingClientRect();
    const seen = Math.max(0, Math.min(height, window.innerHeight - top));
    page.style.setProperty('--foot', `${seen}px`);
  };
  measure();

  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('resize', measure);
  // The board's two sizes move the footer with no scroll. A frame later, as Board.tsx does it:
  // the open chat observes the column this resizes.
  let frame = 0;
  const observer =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(() => {
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(measure);
        });
  observer?.observe(page);

  return () => {
    cancelAnimationFrame(frame);
    observer?.disconnect();
    window.removeEventListener('scroll', measure);
    window.removeEventListener('resize', measure);
  };
}
