// A chat's lines in a list that scrolls: it opens on the newest, follows new ones while the reader
// is at the end, and asks for older ones near the top.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { ChatLines } from './ChatLines.tsx';
import type { ChatFeed } from './useChatFeed.ts';

// How close to the top, in pixels, asks for older lines.
const NEAR_TOP = 80;

const scrollPlace = ({ scrollTop, scrollHeight }: HTMLElement) => ({
  top: scrollTop,
  fromEnd: scrollHeight - scrollTop,
});

export interface ChatScrollerProps {
  feed: ChatFeed;
  className?: string;
  // The list's height can change under the reader.
  resizes?: boolean;
  // False while the caller hides it: it then goes to each new line, and loads no older ones.
  shown?: boolean;
  // Which lines the caller leaves in: a switch of it is no new line, and goes to the end.
  filter?: boolean;
  /** Whose name shows teal, and whose new line the list always goes to. */
  viewerId?: string | null;
}

export function ChatScroller({
  feed: { loading, lines, loadOlder },
  className = '',
  resizes = false,
  shown = true,
  filter = true,
  viewerId,
}: ChatScrollerProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const landed = useRef(false);
  // Where the reader is. `following`: at the end, or on the glide to it.
  const place = useRef({ following: true, top: 0, fromEnd: 0 });
  // What the list drew last, to tell a new line from older ones and from a switched filter.
  const drawn = useRef({ first: '', last: '', filter });
  // The list's height as the observer last saw it; null where nothing observes it.
  const height = useRef<number | null>(null);

  const first = lines[0]?._id ?? '';
  const newest = lines.at(-1);
  const last = newest?._id ?? '';
  const ownNewest = newest?.userId !== undefined && newest.userId === viewerId;

  // The room's first landing jumps before paint, and only a line that comes after it glides.
  // A reader who has scrolled up stays at the line they read, whichever end the new ones are at.
  useLayoutEffect(() => {
    const printer = scroller.current;
    if (loading || !printer) {
      landed.current = false;
      return;
    }
    const before = drawn.current;
    drawn.current = { first, last, filter };
    const isNew = before.last !== last;
    const toEnd =
      !landed.current ||
      (!shown && isNew) ||
      place.current.following ||
      before.filter !== filter ||
      (isNew && ownNewest);
    if (toEnd) {
      place.current.following = true;
      printer.scrollTo({
        top: printer.scrollHeight,
        behavior: landed.current && isNew ? 'smooth' : 'instant',
      });
    } else if (before.first !== first || !isNew) {
      printer.scrollTop = printer.scrollHeight - place.current.fromEnd;
    }
    Object.assign(place.current, scrollPlace(printer));
    landed.current = true;
  }, [lines.length, first, last, ownNewest, loading, shown, filter]);

  function loadNearTop() {
    const printer = scroller.current;
    // No height: a hidden list, whose place says nothing.
    if (!shown || loading || !printer?.clientHeight || printer.scrollTop > NEAR_TOP) return;
    // On its way to the end, as when a phone's chat has just opened: nobody scrolled up here.
    const overflow = printer.scrollHeight - printer.clientHeight;
    if (place.current.following && overflow > NEAR_TOP) return;
    loadOlder?.();
  }

  // Lines that do not fill the list leave nothing to scroll, as with the system lines hidden.
  useEffect(loadNearTop);

  function onScroll() {
    const printer = scroller.current;
    // Already shorter, and not yet moved for it: this says nothing of where the reader was.
    if (!printer || (height.current !== null && printer.clientHeight !== height.current)) return;
    const atEnd = printer.scrollHeight - printer.clientHeight - printer.scrollTop < 8;
    // The glide to the end only goes down, so a step up is the reader's.
    if (atEnd) place.current.following = true;
    else if (printer.scrollTop < place.current.top) place.current.following = false;
    Object.assign(place.current, scrollPlace(printer));
    loadNearTop();
  }

  // A shorter list keeps its top line, which would push the newest ones out of sight.
  useEffect(() => {
    const printer = scroller.current;
    if (!resizes || !printer || typeof ResizeObserver === 'undefined') return;

    height.current = printer.clientHeight;
    const observer = new ResizeObserver(() => {
      height.current = printer.clientHeight;
      // A hidden list forgets its place; it shows its end when it is back.
      if (height.current === 0) place.current.following = true;
      if (place.current.following) {
        printer.scrollTo({ top: printer.scrollHeight, behavior: 'instant' });
      }
      Object.assign(place.current, scrollPlace(printer));
    });
    observer.observe(printer);
    return () => {
      observer.disconnect();
      height.current = null;
    };
  }, [resizes]);

  return (
    <div
      ref={scroller}
      onScroll={onScroll}
      className={`messages text-sm leading-[1.45] ${className}`.trim()}
    >
      <div className="messages-lines">
        {/* The lines arrive in batches, so the room stays empty until they are all in. */}
        <ChatLines lines={loading ? [] : lines} viewerId={viewerId} />
      </div>
    </div>
  );
}
