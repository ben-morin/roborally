// The page's chat room, the route's game or the lobby's 'global': its feed, and the reader's
// half-written message.
import { useState } from 'react';
import { useRouteParam } from '../useRouteParam.ts';
import { useChatFeed } from './useChatFeed.ts';
import type { ChatFeed } from './useChatFeed.ts';

export interface ChatRoom extends ChatFeed {
  roomId: string;
  // Here and not in the form, which goes when a phone is turned on its side.
  draft: string;
  setDraft: (draft: string) => void;
}

export function useChatRoom(): ChatRoom {
  const roomId = useRouteParam('_id') || 'global';
  const feed = useChatFeed(roomId);
  const [draft, setDraft] = useState('');
  return { roomId, ...feed, draft, setDraft };
}
