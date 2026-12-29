// The newest unread player lines, shown for a moment over the chat's button; on a phone the newest
// one alone, under the navbar. How long is the reader's own choice, and may be not at all.
import { useState } from 'react';
import { useTracker } from 'meteor/react-meteor-data';
import { chatToastSecondsFor } from '../../../both/chatToasts.ts';
import { robotShapeFor } from '../../../both/robotShapes.ts';
import type { ChatDoc } from '../../../collections/chat.ts';
import { Games } from '../../../collections/games.ts';
import { Players } from '../../../collections/players.ts';
import { robotSrc } from '../../lib/robotPictures.ts';
import { Toast } from '../layout/Toast.tsx';
import { UserName } from '../users/UserName.tsx';
import { accountRobotShape } from '../users/robotShape.ts';

export const MAX_TOASTS = 3;

// 80px: the button's 12px and 56px, and a gap. It rides over the footer with the button.
const LIST =
  'fixed right-5 bottom-[calc(80px+var(--foot,0px))] z-5 flex w-75 flex-col gap-2 text-left';
// 52px: the phone's 44px navbar, and a gap.
const PHONE_LIST = 'fixed inset-x-3 top-13 z-5 text-left';
const OPEN =
  'flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 rounded-control border-0 bg-transparent py-2.5 pl-3 text-left text-sm leading-[1.4] text-white/80 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal';
export interface ChatToastsProps {
  // Every unread line, oldest first.
  lines: readonly ChatDoc[];
  onOpen: () => void;
  // The dismiss button goes with its toast, so the caller finds the focus a new place.
  onDismissed: () => void;
  phone?: boolean;
}

export function ChatToasts({ lines, onOpen, onDismissed, phone = false }: ChatToastsProps) {
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const hide = (id: string) => setGone((before) => new Set(before).add(id));

  const seconds = useTracker(() => chatToastSecondsFor(Meteor.user()?.chatToastSeconds));
  // Off lets each line go as it comes, or they would all show once it is on again.
  if (seconds === 0 && lines.some((line) => !gone.has(line._id))) {
    setGone(new Set([...gone, ...lines.map((line) => line._id)]));
  }

  // Cut before the filter, or an older line would come back once a newer one goes.
  const shown = lines.slice(phone ? -1 : -MAX_TOASTS).filter((line) => !gone.has(line._id));

  return (
    <div className={phone ? PHONE_LIST : LIST} role="status">
      {shown.map((line) => (
        <Toast
          key={line._id}
          from={phone ? 'above' : 'below'}
          ms={seconds * 1000}
          onExpired={() => hide(line._id)}
          onDismiss={() => {
            hide(line._id);
            onDismissed();
          }}
        >
          <LineButton line={line} onOpen={onOpen} />
        </Toast>
      ))}
    </div>
  );
}

function LineButton({ line, onOpen }: { line: ChatDoc; onOpen: () => void }) {
  const robot = useWriterRobot(line);

  return (
    <button type="button" className={OPEN} title="Open the chat" onClick={onOpen}>
      {robot && <img className="size-7 flex-none" src={robot} alt="" draggable={false} />}
      <span className="min-w-0 flex-1">
        <UserName
          userId={line.userId}
          name={line.author ?? ''}
          className="block truncate font-semibold text-white"
        />
        <span className="line-clamp-3 wrap-anywhere max-md:line-clamp-2">{line.message}</span>
      </span>
    </button>
  );
}

/** The picture of the writer's robot in this game, or undefined for one who has none. */
function useWriterRobot({ gameId, userId }: ChatDoc) {
  return useTracker(() => {
    const robotId = userId && Players.findOne({ gameId, userId })?.robotId;
    if (!robotId) return undefined;
    const shape = robotShapeFor(Games.findOne(gameId)?.robotShape, accountRobotShape(userId));
    return robotSrc(robotId, { shape });
  }, [gameId, userId]);
}
