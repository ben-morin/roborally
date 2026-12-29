// The board page's chat on a phone, over the whole screen. A native <dialog>, so the page behind
// takes no touch and no focus, and the app's own dialog still opens over it.
import { useLayoutEffect, useRef } from 'react';
import type { SyntheticEvent } from 'react';
import { holdPage } from '../../helper/holdPage.ts';
import { trackViewport } from '../../helper/trackViewport.ts';
import { X } from '../icons/X.tsx';
import { ChatBox } from './ChatPanel.tsx';
import { SystemLinesButton } from './SystemLinesButton.tsx';
import type { ChatRoom } from './useChatRoom.ts';

// `chat-sheet` is what tailwind.css stops the page behind from scrolling by. The browser's own
// style for an open <dialog> is a centered box with a border, hence the resets.
const SHEET =
  'chat-sheet fixed inset-x-0 top-(--view-top,0px) bottom-auto m-0 hidden h-(--view-height,100dvh) max-h-none w-full max-w-none flex-col border-0 bg-navy p-3 pt-1 text-white backdrop:bg-navy open:flex';
const CLOSE =
  '-mr-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';

export interface ChatSheetProps {
  room: ChatRoom;
  open: boolean;
  onClose: () => void;
}

export function ChatSheet({ room, open, onClose }: ChatSheetProps) {
  const sheet = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = sheet.current;
    if (!dialog || !open) return;
    dialog.showModal();
    // Not the message field: the keyboard would come up over the lines.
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
  // the history entry the chat stands on would stay.
  function onCancel(event: SyntheticEvent) {
    event.preventDefault();
    onClose();
  }

  return (
    <dialog ref={sheet} className={SHEET} aria-label="Chat" onCancel={onCancel}>
      <div className="mb-1 flex items-center">
        <h3 className="m-0 mr-auto text-base">Chat</h3>
        <SystemLinesButton />
        <button
          ref={close}
          type="button"
          className={CLOSE}
          aria-label="Close the chat"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </div>
      <ChatBox room={room} fill />
    </dialog>
  );
}
