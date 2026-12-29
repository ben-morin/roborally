// An admin page's selection, kept in a search parameter so a reload or a shared link keeps it.
// On a phone the details fill the screen, so they stand on a history entry of their own: Back
// closes them, and does not leave the page.
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

const DETAIL_ENTRY = { detail: true };

function isDetailEntry(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'detail' in state && state.detail === true;
}

export function useSelection(param: string, phone: boolean) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedId = params.get(param);
  const onEntry = isDetailEntry(location.state);
  // Going back takes a moment, and a second tap in it would leave the page.
  const goingBack = useRef(false);
  useEffect(() => {
    goingBack.current = false;
  }, [location.key]);

  // Replacing, but for a phone's first pick: Back leaves the page, and never walks the selections.
  const select = (id: string) => {
    if (phone && selectedId === null) setParams({ [param]: id }, { state: DETAIL_ENTRY });
    else setParams({ [param]: id }, { replace: true, state: onEntry ? DETAIL_ENTRY : null });
  };

  const clear = () => {
    // A shared link has no entry of the list under it.
    if (!onEntry) {
      setParams({}, { replace: true });
      return;
    }
    if (goingBack.current) return;
    goingBack.current = true;
    navigate(-1);
  };

  return { selectedId, select, clear };
}
