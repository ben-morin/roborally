// A replacing redirect for a page with a phone's full-screen chat. An open chat stands on a
// history entry over the page's own. That one goes first, or the page would stay in the history
// and Back would find it.
import { useEffect } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { isChatEntry } from './useChatOpen.ts';

export function RedirectUnderChat({ to }: { to: string }) {
  const underChat = isChatEntry(useLocation().state);
  const navigate = useNavigate();
  useEffect(() => {
    if (underChat) navigate(-1);
  }, [underChat, navigate]);
  return underChat ? null : <Navigate to={to} replace />;
}
