// A row of pill tabs: the `tablist` only. The caller draws the panel or panels, each labelled
// by its tab's id, `<idPrefix>-<id>`.
import { useRef } from 'react';
import type { KeyboardEvent } from 'react';

export interface PillTab {
  id: string;
  label: string;
  // The id of the panel this tab controls. Tabs may share one panel or have one each.
  controls: string;
}

export interface PillTabsProps {
  label: string;
  tabs: PillTab[];
  active: string;
  onPick: (id: string) => void;
  idPrefix: string;
}

// The selected and idle halves below carry the whole of their own color for the same reason a
// component splits a variant: two utilities for one property are ordered by the generated
// stylesheet, not by the order they are written in the class attribute.
// The container query is for the stats card on a tablet, where three tabs are wider than the card.
const TABLIST = 'inline-flex gap-1 rounded-full bg-raised p-1';
const TAB =
  'h-9 max-md:h-11 max-md:px-3 @max-[280px]:px-1.5 cursor-pointer rounded-full border-0 px-[18px] text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal';
const TAB_ACTIVE = 'bg-teal text-navy';
const TAB_IDLE = 'bg-transparent text-white/70 hover:bg-raised-hover hover:text-white';

export function PillTabs({ label, tabs, active, onPick, idPrefix }: PillTabsProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  function onTabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + tabs.length) % tabs.length;
    onPick(tabs[next].id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className={TABLIST}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`${idPrefix}-${tab.id}`}
          aria-selected={tab.id === active}
          aria-controls={tab.controls}
          // Roving tabindex: the tablist is one stop, and the arrows move within it.
          tabIndex={tab.id === active ? 0 : -1}
          ref={(element) => {
            tabRefs.current[index] = element;
          }}
          className={`${TAB} ${tab.id === active ? TAB_ACTIVE : TAB_IDLE}`}
          onClick={() => onPick(tab.id)}
          onKeyDown={(event) => onTabKeys(event, index)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
