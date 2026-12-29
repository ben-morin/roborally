// Shows or hides the game's own lines in the chat, for the heading of every chat of a game.
import { Info } from '../icons/Info.tsx';
import { useSystemLines } from './useSystemLines.ts';

const BUTTON =
  'grid size-9 shrink-0 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 text-white/70 hover:bg-raised-hover hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal max-md:size-11';

export function SystemLinesButton() {
  const [shown, toggle] = useSystemLines();
  const label = shown ? 'Hide system messages' : 'Show system messages';
  return (
    <button type="button" className={BUTTON} aria-label={label} title={label} onClick={toggle}>
      <Info size={18} off={!shown} />
    </button>
  );
}
