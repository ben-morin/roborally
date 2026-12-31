// One room's lines, the last `page` of them at first and `page` more each time older ones are
// asked for.
import { useState } from 'react';
import { useFind, useSubscribe } from 'meteor/react-meteor-data';
import { CHAT_LINES_MAX, CHAT_PAGE } from '../../../both/chatMessage.ts';
import { Chat } from '../../../collections/chat.ts';
import type { ChatDoc } from '../../../collections/chat.ts';

export interface ChatFeed {
  // The lines arrive in batches: until this is false, some may be missing.
  loading: boolean;
  lines: ChatDoc[];
  // Asks for the lines before the first one; undefined with none left, or with some on the way.
  loadOlder: (() => void) | undefined;
}

export function useChatFeed(roomId: string, page = CHAT_PAGE): ChatFeed {
  // For the room it was asked in: another one starts at one page again.
  const [asked, setAsked] = useState({ roomId, count: page });
  const count = asked.roomId === roomId ? asked.count : page;
  const waiting = useSubscribe('chat', roomId, count)();
  // The lines that are here stay on the screen while older ones come.
  const loading = waiting && count === page;
  // Sorted, since older lines arrive after the newer ones.
  const lines = useFind(() => Chat.find({ gameId: roomId }, { sort: { submitted: 1 } }), [roomId]);
  // Fewer than asked for is the whole room.
  const mayHaveOlder = lines.length >= count && lines.length < CHAT_LINES_MAX;
  // From what is here and not from `count`: the lines said since then are part of it.
  const next = Math.min(CHAT_LINES_MAX, lines.length + page);
  const loadOlder = waiting || !mayHaveOlder ? undefined : () => setAsked({ roomId, count: next });
  return { loading, lines, loadOlder };
}
