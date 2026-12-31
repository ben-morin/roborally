// The board page's chat on a phone, over the whole screen.
import { Sheet } from '../layout/Sheet.tsx';
import { ChatBox } from './ChatPanel.tsx';
import { SystemLinesButton } from './SystemLinesButton.tsx';
import type { ChatRoom } from './useChatRoom.ts';

export interface ChatSheetProps {
  room: ChatRoom;
  open: boolean;
  onClose: () => void;
}

export function ChatSheet({ room, open, onClose }: ChatSheetProps) {
  return (
    <Sheet
      title="Chat"
      closeLabel="Close the chat"
      open={open}
      onClose={onClose}
      actions={<SystemLinesButton />}
    >
      <ChatBox room={room} fill shown={open} />
    </Sheet>
  );
}
