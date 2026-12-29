// Where an admin page draws its selection: the right column, or a phone's whole screen, where
// the column would be under the list and out of sight.
import type { ReactNode } from 'react';
import { Panel } from '../layout/Panel.tsx';
import { Sheet, SheetBody } from '../layout/Sheet.tsx';

const NOTE = 'm-0 text-center text-muted';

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
  if (!phone) {
    return (
      <div className="stack right-panel">
        <Panel>{children || <p className={NOTE}>Pick a {kind}</p>}</Panel>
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
