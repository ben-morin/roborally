// Where an admin page draws its selection: the right column, or a phone's whole screen, where
// the column would be under the list and out of sight.
import type { ReactNode } from 'react';
import { X } from '../icons/X.tsx';
import { Panel } from '../layout/Panel.tsx';
import { Sheet, SheetBody } from '../layout/Sheet.tsx';

const NOTE = 'm-0 text-center text-muted';
const CLOSE =
  'absolute top-1.5 right-1.5 grid size-9 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';

export interface DetailPanelProps {
  phone: boolean;
  /** The page's name, over the sheet: where its X goes back to. */
  title: string;
  /** What is picked here, as `user`. */
  kind: string;
  selectedId: string | null;
  loading: boolean;
  onClose: () => void;
  /** The selection's details, or nothing while there are none. */
  children: ReactNode;
}

export function DetailPanel({
  phone,
  title,
  kind,
  selectedId,
  loading,
  onClose,
  children,
}: DetailPanelProps) {
  function closeColumn() {
    // The X goes with the details, so the focus goes back to the row. The Add user form has none.
    document.querySelector<HTMLElement>(`[data-${kind}="${selectedId}"]`)?.focus();
    onClose();
  }

  if (!phone) {
    return (
      <div className="stack right-panel">
        <Panel className="relative">
          {children ? (
            <>
              <button
                type="button"
                className={CLOSE}
                aria-label={`Close the ${kind}`}
                onClick={closeColumn}
              >
                <X size={18} />
              </button>
              {children}
            </>
          ) : (
            <p className={NOTE}>Pick a {kind}</p>
          )}
        </Panel>
      </div>
    );
  }
  return (
    <Sheet
      title={title}
      label={`The ${kind}`}
      closeLabel={`Close the ${kind}`}
      open={selectedId !== null}
      onClose={onClose}
    >
      {selectedId !== null && (
        // From the top for each selection.
        <SheetBody key={selectedId}>
          {children || (
            <p className={NOTE}>{loading ? 'Loading…' : `This ${kind} is not here any more.`}</p>
          )}
        </SheetBody>
      )}
    </Sheet>
  );
}
