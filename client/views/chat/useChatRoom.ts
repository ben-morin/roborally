// The page's chat room, the route's game or the lobby's 'global': its feed, and the reader's
// half-written message.
import { useState } from 'react';
import { useFind, useSubscribe } from 'meteor/react-meteor-data';
import { Chat } from '../../../collections/chat.ts';
import type { ChatDoc } from '../../../collections/chat.ts';
import { useRouteParam } from '../useRouteParam.ts';

export interface ChatRoom {
  roomId: string;
  // The lines arrive in batches: until this is false, some may be missing.
  loading: boolean;
  lines: ChatDoc[];
  // Here and not in the form, which goes when a phone is turned on its side.
  draft: string;
  setDraft: (draft: string) => void;
}

export function useChatRoom(): ChatRoom {
  const roomId = useRouteParam('_id') || 'global';
  const loading = useSubscribe('chat', roomId)();
  // Unfiltered on purpose, as the helper this replaces was: the `chat` publication sends one
  // room, so the local collection is that room.
  const lines = useFind(() => Chat.find());
  const [draft, setDraft] = useState('');
  return { roomId, loading, lines, draft, setDraft };
}
