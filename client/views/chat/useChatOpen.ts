// Whether the chat behind the corner button is open. On a phone an open chat fills the screen, so it stands
// on a history entry of its own: Back closes the chat, and does not leave the page.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

const CHAT_ENTRY = { chat: true };

/** Whether this history entry is an open chat's. */
export function isChatEntry(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'chat' in state && state.chat === true;
}

export function useChatOpen(phone: boolean) {
  const location = useLocation();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const onEntry = isChatEntry(location.state);
  // Going back takes a moment, and a second tap in it would leave the page.
  const goingBack = useRef(false);
  useEffect(() => {
    goingBack.current = false;
  }, [location.key]);

  const show = useCallback(() => {
    if (phone) navigate(location.pathname, { state: CHAT_ENTRY });
    else setOpened(true);
  }, [phone, navigate, location.pathname]);

  const hide = useCallback(() => {
    setOpened(false);
    if (!onEntry || goingBack.current) return;
    goingBack.current = true;
    navigate(-1);
  }, [onEntry, navigate]);

  // Either one: a phone turned on its side is wide enough for the corner panel.
  return { open: opened || onEntry, show, hide };
}
