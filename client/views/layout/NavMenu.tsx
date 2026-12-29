// A phone's page links, behind one button: in a row they leave the account's name no room.
import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { Menu } from '../icons/Menu.tsx';
import { X } from '../icons/X.tsx';

const BUTTON =
  'grid size-11 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';
const PANEL =
  'absolute top-[calc(100%+8px)] left-3 z-20 m-0 w-48 list-none rounded-panel border border-line bg-navy-deep p-2 shadow-[0_24px_60px_-24px_rgba(0,0,0,.7)]';
const LINK =
  'flex h-11 items-center rounded-control px-3 font-display text-sm font-bold tracking-[.08em] uppercase no-underline hover:bg-raised hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';

export interface PageLink {
  to: string;
  label: string;
  /** Current on this address alone, and not on the ones under it. */
  end?: boolean;
}

export function NavMenu({ links }: { links: readonly PageLink[] }) {
  const { key } = useLocation();
  // The page it was opened on, so that any way to another page closes it, Back too.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === key;
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      // A document-level click always has an element target.
      if (!box.current?.contains(event.target as Node)) setOpenOn(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpenOn(null);
      button.current?.focus();
    };
    // Capture, as the accounts panel's: a click there may take its own target off the page first.
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={box}>
      <button
        ref={button}
        type="button"
        className={BUTTON}
        aria-label="Pages"
        aria-expanded={open}
        onClick={() => setOpenOn(open ? null : key)}
      >
        {open ? <X size={22} /> : <Menu size={22} />}
      </button>
      {open && (
        <ul className={PANEL}>
          {links.map(({ to, label, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) => `${LINK} ${isActive ? 'text-teal' : 'text-white/70'}`}
              >
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
