import { PlayIcon, StopIcon } from "@heroicons/react/24/outline";
import { DateTime } from "luxon";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ForgotToStopDialog } from "../components/ForgotToStopDialog";
import { LabelSuggestions } from "../components/LabelSuggestions";
import { NameAfterwards } from "../components/NameAfterwards";
import { TaskLabel } from "../components/TaskLabel";
import { Totals } from "../components/Totals";
import { inPeriod, periodOf } from "../core";
import { endEntry, startEntry, type TaskEntry, useStore } from "../store";
import { useNow } from "../useNow";
import { formatDuration, formatTimer } from "../util";

/** Older tasks are found by typing. */
const MAX_TASKS = 50;

export function TrackPage() {
  const isMe = useStore((s) => s.isMe);
  const nameAfterwards = useStore((s) => s.nameAfterwards);
  if (!isMe) {
    return (
      <p className="p-4">
        You are looking at the times of someone else. Choose yourself at the top
        to track your own time.
      </p>
    );
  }
  return nameAfterwards ? <NameAfterwards /> : <BigTimer />;
}

function BigTimer() {
  const running = useStore((s) => s.running);
  const hasTasks = useStore((s) => s.labels.length > 0);
  const [label, setLabel] = useState("");

  const start = (text: string) => {
    if (!text.trim()) return;
    startEntry(text);
    setLabel("");
  };
  const input = (
    <TaskInput
      label={label}
      placeholder={running ? "Something new" : "project: task"}
      onChange={setLabel}
      onStart={() => start(label)}
    />
  );

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 grow overflow-y-auto overscroll-contain">
        <Totals />
        {running ? (
          // while something new is typed, the keyboard needs the space
          <RunningTimer key={running.id} entry={running} small={label !== ""} />
        ) : (
          <div className="space-y-3 p-3">
            {!hasTasks && (
              <>
                <h1 className="text-3xl font-bold">Start your first task</h1>
                <p>
                  Type what you are working on and press play. When you switch,
                  start the next task, and the last one stops by itself.
                </p>
              </>
            )}
            <h2 className="text-xl font-medium">What are you working on?</h2>
            {input}
            {!hasTasks && (
              <p>
                Group tasks by project with a colon, as in{" "}
                <b>garden: plant tulips</b>. A backup of an older version can be
                imported under{" "}
                <Link className="link" to="/more/backup">
                  More, Backup
                </Link>
                .
              </p>
            )}
          </div>
        )}
        <NeverStopped />
        <div className="px-3 pt-2">
          {label ? (
            <LabelSuggestions
              typed={label}
              max={12}
              // a project alone is not finished yet, anything else starts at once
              onPick={(text) =>
                text.endsWith(": ") ? setLabel(text) : start(text)
              }
            />
          ) : (
            <RecentTasks running={running} />
          )}
        </div>
      </div>
      {running && <div className="p-3">{input}</div>}
    </div>
  );
}

function TaskInput({
  label,
  placeholder,
  onChange,
  onStart,
}: {
  label: string;
  placeholder: string;
  onChange: (label: string) => void;
  onStart: () => void;
}) {
  return (
    <form
      className="flex gap-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        onStart();
      }}
    >
      <input
        type="text"
        className="input input-bordered min-w-0 grow"
        placeholder={placeholder}
        aria-label="What are you working on?"
        value={label}
        onChange={(ev) => onChange(ev.target.value)}
      />
      <button className="btn" aria-label="Start" disabled={!label.trim()}>
        <PlayIcon className="w-5" />
      </button>
    </form>
  );
}

function RunningTimer({ entry, small }: { entry: TaskEntry; small: boolean }) {
  const now = useNow();
  const [forgot, setForgot] = useState(false);
  const time = formatTimer(now - entry.start);

  if (small) {
    return (
      <div className="flex gap-2 p-3">
        <span className="min-w-0 grow truncate">{entry.label}</span>
        <span className="font-bold tabular-nums">{time}</span>
      </div>
    );
  }

  const start = DateTime.fromMillis(entry.start);
  const startedToday = start.hasSame(DateTime.fromMillis(now), "day");
  return (
    <div className="p-3">
      <h1 className="line-clamp-2 break-words text-2xl font-bold">
        <TaskLabel label={entry.label} />
      </h1>
      <div className="text-[clamp(3rem,20vw,6rem)] font-extrabold leading-tight tracking-tight tabular-nums">
        {time}
      </div>
      <p>
        since{" "}
        {start.toLocaleString(
          startedToday ? DateTime.TIME_SIMPLE : DateTime.DATETIME_MED,
        )}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          className="btn btn-error grow"
          onClick={() => endEntry(entry.id)}
        >
          <StopIcon className="w-5" /> Stop
        </button>
        <button className="btn" onClick={() => setForgot(true)}>
          Forgot to stop?
        </button>
      </div>
      {forgot && (
        <ForgotToStopDialog entry={entry} onClose={() => setForgot(false)} />
      )}
    </div>
  );
}

/** Points to older timers that still need an end. */
function NeverStopped() {
  const count = useStore(
    (s) => s.issues.filter(({ kind }) => kind === "never-stopped").length,
  );
  if (!count) return null;
  return (
    <p className="px-3 py-1 text-sm">
      {count === 1
        ? "An older timer was never stopped."
        : `${count} older timers were never stopped.`}{" "}
      <Link className="link" to="/entries">
        Fix it in Entries
      </Link>
    </p>
  );
}

function RecentTasks({ running }: { running?: TaskEntry }) {
  const labels = useStore((s) => s.labels);
  const work = useStore((s) => s.work);
  const timeToday = useMemo(() => {
    const times = new Map<string, number>();
    for (const { label, start, end } of inPeriod(
      work,
      periodOf("day", Date.now()),
    ))
      times.set(label, (times.get(label) ?? 0) + end - start);
    return times;
  }, [work]);

  const tasks = labels
    .filter(({ label }) => label !== running?.label)
    .slice(0, MAX_TASKS);
  if (!tasks.length) return null;
  return (
    <>
      <h2 className="text-lg font-medium">
        {running ? "Switch to" : "Continue"}
      </h2>
      {tasks.map(({ label }) => (
        <div
          key={label}
          className="entries-page-entry flex items-center gap-2 py-1"
        >
          <span className="line-clamp-2 min-w-0 grow break-words font-medium">
            <TaskLabel label={label} />
          </span>
          {timeToday.has(label) && (
            <span className="shrink-0 whitespace-nowrap text-sm tabular-nums">
              {formatDuration(timeToday.get(label)!)}
            </span>
          )}
          <button
            className="btn btn-ghost btn-sm"
            aria-label={`Start ${label}`}
            onClick={() => startEntry(label)}
          >
            <PlayIcon className="w-5" />
          </button>
        </div>
      ))}
    </>
  );
}
