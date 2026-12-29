// A layer over a phone's whole screen: the chat, and an admin list's details. A native
// <dialog>, so the page behind takes no touch and no focus, and the app's own dialog still
// opens over it. The caller owns `open`, and the history entry that Back closes.
import { useLayoutEffect, useRef } from 'react';
import type { ReactNode, SyntheticEvent } from 'react';
import { holdPage } from '../../helper/holdPage.ts';
import { trackViewport } from '../../helper/trackViewport.ts';
import { X } from '../icons/X.tsx';

// `phone-sheet` is what tailwind.css stops the page behind from scrolling by. The browser's own
// style for an open <dialog> is a centered box with a border, hence the resets.
const SHEET =
  'phone-sheet fixed inset-x-0 top-(--view-top,0px) bottom-auto m-0 hidden h-(--view-height,100dvh) max-h-none w-full max-w-none flex-col border-0 bg-navy p-3 pt-1 text-white backdrop:bg-navy open:flex';
const CLOSE =
  '-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';
// `sheet-body` is what holdPage.ts lets a finger scroll. 11px wider than its content, as the
// chat's list is (game.css), so the scrollbar stands beside the fields and not on them. The 4px
// at the left are room for a focus ring, which a scroller cuts off at its edge.
const BODY =
  'sheet-body -mr-[11px] -ml-1 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-1 pl-1 [scrollbar-color:var(--color-scrollbar)_transparent] [scrollbar-width:thin]';

export interface SheetProps {
  title: string;
  /** What a screen reader calls the sheet, where the title is not it. */
  label?: string;
  closeLabel: string;
  open: boolean;
  onClose: () => void;
  /** Buttons before the X. */
  actions?: ReactNode;
  children: ReactNode;
}

export function Sheet({
  title,
  label = title,
  closeLabel,
  open,
  onClose,
  actions,
  children,
}: SheetProps) {
  const sheet = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = sheet.current;
    if (!dialog || !open) return;
    dialog.showModal();
    // Not a field: the keyboard would come up over the content.
    close.current?.focus();
    const untrack = trackViewport(dialog);
    const release = holdPage(dialog);
    return () => {
      untrack();
      release();
      dialog.close();
    };
  }, [open]);

  // Escape, and Back on an Android phone. The browser would close the element by itself, and
  // the history entry the sheet stands on would stay.
  function onCancel(event: SyntheticEvent) {
    event.preventDefault();
    onClose();
  }

  return (
    <dialog ref={sheet} className={SHEET} aria-label={label} onCancel={onCancel}>
      <div className="mb-1 flex items-center">
        <h3 className="m-0 mr-auto text-base">{title}</h3>
        {actions}
        <button
          ref={close}
          type="button"
          className={CLOSE}
          aria-label={closeLabel}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** A sheet's content that scrolls as one page. The chat has a list of its own instead. */
export function SheetBody({ children }: { children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);

  // The keyboard makes the sheet shorter after the tap, and could leave the tapped field under it.
  useLayoutEffect(() => {
    const element = body.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const field = document.activeElement;
      if (field instanceof HTMLInputElement && element.contains(field)) {
        field.scrollIntoView({ block: 'nearest' });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col">
      <div ref={body} className={BODY}>
        {/* The sheet's own width, whether or not the browser's scrollbar takes any. */}
        <div className="w-[100cqw]">{children}</div>
      </div>
    </div>
  );
}
