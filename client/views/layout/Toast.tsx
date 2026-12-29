// One toast: a box that goes away by itself, but not from under a pointer or the focus.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { X } from '../icons/X.tsx';

export const TOAST_MS = 6000;

const BOX =
  'flex items-start rounded-control border border-white/18 bg-navy-deep shadow-[0_10px_26px_rgba(0,0,0,.5)] motion-reduce:animate-none';
const FROM_BELOW = `${BOX} animate-toast-in`;
const FROM_ABOVE = `${BOX} animate-toast-down`;
const DISMISS =
  'grid size-9 max-md:size-11 shrink-0 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';

export interface ToastProps {
  /** Where it slides in from. */
  from: 'above' | 'below';
  /** How long it stays, in milliseconds. */
  ms?: number;
  onExpired: () => void;
  onDismiss: () => void;
  children: ReactNode;
}

export function Toast({ from, ms = TOAST_MS, onExpired, onDismiss, children }: ToastProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [expired, setExpired] = useState(false);
  const held = hovered || focused;

  useEffect(() => {
    if (held) return;
    const timer = setTimeout(() => setExpired(true), ms);
    return () => clearTimeout(timer);
  }, [held, ms]);

  // Its own state, so that the timer does not restart with the parent's every render.
  useEffect(() => {
    if (expired) onExpired();
  }, [expired, onExpired]);

  return (
    <div
      className={from === 'above' ? FROM_ABOVE : FROM_BELOW}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {children}
      <button type="button" className={DISMISS} aria-label="Dismiss" onClick={onDismiss}>
        <X size={14} />
      </button>
    </div>
  );
}
