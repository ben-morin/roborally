// The toast of `showToast`, under the navbar. The chat's own are in ChatToasts.tsx.
import { useSyncExternalStore } from 'react';
import { currentToast, hideToast, subscribeToast } from '../../helper/toast.ts';
import { Toast } from './Toast.tsx';

// 12px under the navbar on a wide window, 8px on a phone, as the chat's there. Over the chat's
// `z-5`, and under the navbar's `z-10`.
const PLACE =
  'fixed top-17 right-5 z-6 w-75 text-left max-md:inset-x-3 max-md:top-13 max-md:w-auto';
const TEXT =
  'm-0 min-w-0 flex-1 self-center py-2 pl-3 text-sm leading-[1.4] font-semibold text-white';

export function AppToast() {
  const toast = useSyncExternalStore(subscribeToast, currentToast);

  // There while empty too: a screen reader reads out only what changes in it.
  return (
    <div className={PLACE} role="status">
      {toast && (
        <Toast key={toast.id} from="above" onExpired={hideToast} onDismiss={hideToast}>
          <p className={TEXT}>{toast.text}</p>
        </Toast>
      )}
    </div>
  );
}
