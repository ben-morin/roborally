// The site's numbers, beside the lists on the ranking page. The server counts them once an hour
// into one document; this only draws it.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useSubscribe, useTracker } from 'meteor/react-meteor-data';
import { BoardBox } from '../../../both/board_box.ts';
import { Stats, STATS_ID } from '../../../collections/stats.ts';
import type { StatsDoc, TitleCounter } from '../../../collections/stats.ts';
import {
  barWidths,
  countOf,
  formatAverage,
  formatCount,
  percentages,
  weekBars,
  weeksSummary,
} from '../../lib/stats.ts';
import { RadioGroup } from '../game/RadioGroup.tsx';
import { PillTabs } from '../layout/PillTabs.tsx';
import { UserName } from '../users/UserName.tsx';

const TABS = [
  { id: 'numbers', label: 'Numbers', controls: 'stats-numbers' },
  { id: 'trends', label: 'Trends', controls: 'stats-trends' },
  { id: 'robots', label: 'Robots', controls: 'stats-robots' },
];

// The widths below are the card's own, not the window's: the column is narrowest on a tablet.
const PANELS = '@container mt-5 grid grid-cols-[minmax(0,1fr)]';
// The panels share one cell, so the card is always as tall as the tallest one and a tab change
// moves nothing under it. `invisible` also hides a panel from the Tab key and a screen reader.
const PANEL_SHOWN = 'col-start-1 row-start-1 min-w-0';
const PANEL_HIDDEN = 'invisible col-start-1 row-start-1 min-w-0';

// `text-white/70`, not `text-muted`, which is too weak on the raised fill.
const TILES = 'm-0 grid list-none grid-cols-3 gap-2 p-0 @max-[280px]:grid-cols-2';
const TILE =
  'flex min-w-0 flex-col items-center gap-0.5 rounded-control bg-raised px-1.5 py-3 text-center';
const TILE_NUMBER = 'font-display text-2xl leading-[1.2] font-bold';
const TILE_LABEL = 'text-[13px] leading-[1.3] text-white/70';

const EYEBROW_FIRST =
  'mt-0 mb-2 text-left text-xs font-semibold tracking-[.08em] text-white/70 uppercase';
const EYEBROW =
  'mt-5 mb-2 text-left text-xs font-semibold tracking-[.08em] text-white/70 uppercase';

const ROWS = 'm-0 flex list-none flex-col gap-2 p-0';
const RECORD =
  'flex items-center gap-3 rounded-control bg-raised px-3 py-2 text-left @max-[280px]:flex-col @max-[280px]:items-start @max-[280px]:gap-0';
const RECORD_TEXT = 'flex min-w-0 flex-1 flex-col';
const RECORD_LABEL = 'text-[13px] leading-[1.4] text-white/70';
const RECORD_NAME = 'text-base leading-[1.4] font-semibold wrap-anywhere';
// Two lines in a narrow card, which are no taller than the label and the name beside them.
const RECORD_DETAIL =
  'shrink-0 text-right text-sm leading-[1.4] text-white/70 @max-[360px]:max-w-25 @max-[280px]:max-w-none @max-[280px]:text-left';
// One line at every width: the dash beside it leaves the room.
const RECORD_NO_DATA = 'shrink-0 text-sm leading-[1.4] whitespace-nowrap text-white/70';

// In a narrow card the toggle takes its own line, in the middle.
const TITLES_HEAD = 'mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2';
const TITLES_EYEBROW =
  'm-0 text-left text-xs font-semibold tracking-[.08em] text-white/70 uppercase @max-[300px]:w-full';
const TITLES_TOGGLE = 'inline-grid grid-cols-2 rounded-full bg-raised p-1 @max-[300px]:mx-auto';

const CHART = 'rounded-control bg-raised p-3';
const BARS = 'flex h-[66px] items-end gap-1.5';
// `min-w-0`, or a number wider than its bar makes that bar wider than the others.
const WEEK = 'flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-[3px]';
const WEEK_NUMBER = 'text-xs leading-none text-white/85';
const WEEK_BAR = 'w-full max-w-6 rounded-t-[4px] bg-teal';
const AXIS = 'mt-1.5 flex justify-between border-t border-line pt-1.5 text-xs text-white/70';

const SHARE_ROW =
  'relative flex min-h-8 items-center justify-between gap-3 overflow-hidden rounded-control bg-raised px-3 py-1 text-left text-sm';
const SHARE_FILL = 'absolute inset-y-0 left-0 bg-teal/28';
const SHARE_NAME = 'relative min-w-0 font-semibold';
const SHARE_VALUE = 'relative shrink-0 text-white/85';

const boardTitle = (boardName: string) => BoardBox.getBoardOrPlaceholder(boardName).title;

export function StatsCard() {
  useSubscribe('stats');
  const stats = useTracker(() => Stats.findOne(STATS_ID));

  return (
    <>
      <h3 className="mt-0 text-lg">Stats</h3>
      <hr className="star-well mt-3 mb-7" />
      {/* Nothing until the document is here: "no games" would be a guess. */}
      {stats &&
        (stats.games === 0 ? (
          <p className="my-0 text-base text-white/70">No games finished yet.</p>
        ) : (
          <StatsTabs stats={stats} />
        ))}
    </>
  );
}

interface StatsProps {
  stats: StatsDoc;
}

function StatsTabs({ stats }: StatsProps) {
  const [shown, setShown] = useState(TABS[0].id);

  return (
    <>
      <div className="@container">
        <PillTabs
          label="Stats views"
          tabs={TABS}
          active={shown}
          onPick={setShown}
          idPrefix="stats-tab"
        />
      </div>
      <div className={PANELS}>
        <div
          role="tabpanel"
          id="stats-numbers"
          aria-labelledby="stats-tab-numbers"
          className={shown === 'numbers' ? PANEL_SHOWN : PANEL_HIDDEN}
        >
          <Numbers stats={stats} />
        </div>
        <div
          role="tabpanel"
          id="stats-trends"
          aria-labelledby="stats-tab-trends"
          className={shown === 'trends' ? PANEL_SHOWN : PANEL_HIDDEN}
        >
          <Trends stats={stats} />
        </div>
        <div
          role="tabpanel"
          id="stats-robots"
          aria-labelledby="stats-tab-robots"
          className={shown === 'robots' ? PANEL_SHOWN : PANEL_HIDDEN}
        >
          <RobotTitles stats={stats} />
        </div>
      </div>
    </>
  );
}

function Numbers({ stats }: StatsProps) {
  const {
    friendliestBoard,
    deadliestBoard,
    longestGame,
    shortestWin,
    bestWinRate,
    mostFlags,
    mostDestroyed,
  } = stats;

  return (
    <>
      <ul className={TILES}>
        <Tile value={stats.players} one="player" many="players" />
        <Tile value={stats.games} one="game played" many="games played" />
        <li className={TILE}>
          <span className={TILE_NUMBER}>{formatAverage(stats.robotsPerGame)}</span>
          <span className={TILE_LABEL}>robots per game</span>
        </li>
        <Tile value={stats.rounds} one="round played" many="rounds played" />
        <Tile value={stats.flags} one="flag touched" many="flags touched" />
        <Tile value={stats.robotsDestroyed} one="robot destroyed" many="robots destroyed" />
      </ul>
      <h4 className={EYEBROW}>Records</h4>
      <ul className={ROWS}>
        {/* The two board records and the win rate need several games, so their rows wait for them. */}
        <BoardRecord
          label="Friendliest board"
          boardName={friendliestBoard?.boardName}
          detail={
            friendliestBoard && `${Math.round(friendliestBoard.share * 100)}% of flags touched`
          }
        />
        <BoardRecord
          label="Deadliest board"
          boardName={deadliestBoard?.boardName}
          detail={
            deadliestBoard &&
            `${formatAverage(deadliestBoard.destroyedPerGame)} robots lost per game`
          }
        />
        {longestGame && (
          <BoardRecord
            label="Longest game on"
            boardName={longestGame.boardName}
            detail={countOf(longestGame.rounds, 'round', 'rounds')}
          />
        )}
        {shortestWin && (
          <BoardRecord
            label="Shortest flag win on"
            boardName={shortestWin.boardName}
            detail={countOf(shortestWin.rounds, 'round', 'rounds')}
          />
        )}
        <RecordRow
          label="Best win rate"
          name={bestWinRate && <UserName userId={bestWinRate.userId} name={bestWinRate.name} />}
          detail={
            bestWinRate
              ? `${Math.round((bestWinRate.wins / bestWinRate.games) * 100)}% of ${formatCount(bestWinRate.games)} games`
              : null
          }
        />
        {mostFlags && (
          <RecordRow
            label="Most flags touched"
            name={<UserName userId={mostFlags.userId} name={mostFlags.name} />}
            detail={countOf(mostFlags.flags, 'flag', 'flags')}
          />
        )}
        {mostDestroyed && (
          <RecordRow
            label="Most destroyed player"
            name={<UserName userId={mostDestroyed.userId} name={mostDestroyed.name} />}
            detail={countOf(mostDestroyed.destroyed, 'robot lost', 'robots lost')}
          />
        )}
      </ul>
    </>
  );
}

interface TileProps {
  value: number;
  one: string;
  many: string;
}

function Tile({ value, one, many }: TileProps) {
  return (
    <li className={TILE}>
      <span className={TILE_NUMBER}>{formatCount(value)}</span>
      <span className={TILE_LABEL}>{value === 1 ? one : many}</span>
    </li>
  );
}

interface BoardRecordProps {
  label: string;
  boardName: string | undefined;
  detail: string | null;
}

function BoardRecord({ label, boardName, detail }: BoardRecordProps) {
  return (
    <RecordRow
      label={label}
      name={boardName === undefined ? undefined : boardTitle(boardName)}
      detail={detail}
    />
  );
}

interface RecordRowProps {
  label: string;
  name: ReactNode;
  /** Null while there are too few games to tell. */
  detail: string | null;
}

function RecordRow({ label, name, detail }: RecordRowProps) {
  return (
    <li className={RECORD}>
      <span className={RECORD_TEXT}>
        <span className={RECORD_LABEL}>{label}</span>
        {/* The dash is for the eye: "not enough data" already says it to a screen reader. */}
        <span className={RECORD_NAME}>{name ?? <span aria-hidden="true">–</span>}</span>
      </span>
      {detail === null ? (
        <span className={RECORD_NO_DATA}>not enough data</span>
      ) : (
        <span className={RECORD_DETAIL}>{detail}</span>
      )}
    </li>
  );
}

interface RobotTitle {
  counter: TitleCounter;
  label: string;
  one: string;
  many: string;
}

const ROBOT_TITLES: RobotTitle[] = [
  { counter: 'pushes', label: 'Biggest bully', one: 'push', many: 'pushes' },
  { counter: 'timesPushed', label: 'Most bullied', one: 'time pushed', many: 'times pushed' },
  { counter: 'hitsGiven', label: 'Sharpest shooter', one: 'hit', many: 'hits' },
  { counter: 'hitsTaken', label: 'Favorite target', one: 'hit taken', many: 'hits taken' },
  { counter: 'pits', label: 'Pit magnet', one: 'fall', many: 'falls' },
  { counter: 'boardDamage', label: 'Laser sponge', one: 'damage', many: 'damage' },
  { counter: 'roundsDown', label: 'Sleepiest robot', one: 'round asleep', many: 'rounds asleep' },
  { counter: 'optionCards', label: 'Gadget collector', one: 'option card', many: 'option cards' },
  { counter: 'beltTiles', label: 'Easy rider', one: 'tile by belt', many: 'tiles by belt' },
  { counter: 'gearTurns', label: 'Spin doctor', one: 'spin', many: 'spins' },
  { counter: 'pusherMoves', label: 'Pushover', one: 'shove', many: 'shoves' },
];

const MEASURES = [
  { label: 'Total' },
  { label: 'Per game', title: 'Average for players with 5 games or more' },
];

function RobotTitles({ stats }: StatsProps) {
  const [measure, setMeasure] = useState(0);
  const perGame = measure === 1;

  return (
    <>
      <div className={TITLES_HEAD}>
        <h4 id="stats-titles" className={TITLES_EYEBROW}>
          Robot titles
        </h4>
        <RadioGroup
          labelledBy="stats-titles"
          className={TITLES_TOGGLE}
          choices={MEASURES}
          checked={measure}
          onChoose={setMeasure}
        />
      </div>
      <ul className={ROWS}>
        {ROBOT_TITLES.map(({ counter, label, one, many }) => {
          // `?.`: a document from the release before has no titles until the server rebuilds it.
          const leader = stats.titles?.[counter][perGame ? 'perGame' : 'total'];
          return (
            <RecordRow
              key={counter}
              label={label}
              name={leader && <UserName userId={leader.userId} name={leader.name} />}
              detail={
                leader
                  ? perGame
                    ? `${formatAverage(leader.value)} ${many}`
                    : countOf(leader.value, one, many)
                  : null
              }
            />
          );
        })}
      </ul>
    </>
  );
}

function Trends({ stats }: StatsProps) {
  const weeks = weekBars(stats.weeks);
  const { flag, lastRobot, nobody } = stats.endings;
  const [flagShare, lastRobotShare, nobodyShare] = percentages([flag, lastRobot, nobody]);
  const boardWidths = barWidths(stats.topBoards.map((board) => board.games));

  return (
    <>
      <h4 className={EYEBROW_FIRST}>Games per week</h4>
      <div role="img" aria-label={weeksSummary(stats.weeks)} className={CHART}>
        <div className={BARS}>
          {weeks.map((week) => (
            <div
              key={week.start}
              className={WEEK}
              title={`Week of ${week.label}: ${countOf(week.games, 'game', 'games')}`}
            >
              {week.numbered && <span className={WEEK_NUMBER}>{formatCount(week.games)}</span>}
              <span className={WEEK_BAR} style={{ height: week.height }} />
            </div>
          ))}
        </div>
        <div className={AXIS}>
          <span>{weeks[0]?.label}</span>
          <span>This week</span>
        </div>
      </div>
      <h4 className={EYEBROW}>How games end</h4>
      <ul className={ROWS}>
        <ShareRow name="Reached the last flag" value={`${flagShare}%`} width={flagShare} />
        <ShareRow name="Last robot left" value={`${lastRobotShare}%`} width={lastRobotShare} />
        <ShareRow name="Nobody won" value={`${nobodyShare}%`} width={nobodyShare} />
      </ul>
      <h4 className={EYEBROW}>Favorite boards</h4>
      <ul className={ROWS}>
        {stats.topBoards.map(({ boardName, games }, index) => (
          <ShareRow
            key={boardName}
            name={boardTitle(boardName)}
            value={countOf(games, 'game', 'games')}
            width={boardWidths[index]}
          />
        ))}
      </ul>
    </>
  );
}

interface ShareRowProps {
  name: string;
  value: string;
  /** How much of the row its bar fills, in percent. */
  width: number;
}

function ShareRow({ name, value, width }: ShareRowProps) {
  return (
    <li className={SHARE_ROW} title={`${name}: ${value}`}>
      <span aria-hidden="true" className={SHARE_FILL} style={{ width: `${width}%` }} />
      <span className={SHARE_NAME}>{name}</span>
      <span className={SHARE_VALUE}>{value}</span>
    </li>
  );
}
