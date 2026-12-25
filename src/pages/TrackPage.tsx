import { PlayIcon, StopIcon } from "@heroicons/react/24/outline";
import { DateTime } from "luxon";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ForgotToStopDialog } from "../components/ForgotToStopDialog";
import { LabelSuggestions } from "../components/LabelSuggestions";
import { NameAfterwards } from "../components/NameAfterwards";
import { useProjectColor } from "../components/projectColor";
import { TaskLabel } from "../components/TaskLabel";
import { Totals } from "../components/Totals";
import { cleanLabel, inPeriod, periodOf } from "../core";
import { endEntry, startEntry, type TaskEntry, useStore } from "../store";
import { useNow } from "../useNow";
import { formatDuration, formatTimer } from "../util";

/** Older tasks are found by typing. */
const MAX_TASKS = 50;

export function TrackPage() {
  const isMe = useStore((s) => s.isMe);
  const me = useStore((s) => s.people[0]?.id ?? "");
  const setPerson = useStore((s) => s.setPerson);
  const nameAfterwards = useStore((s) => s.nameAfterwards);
  if (!isMe) {
    return (
      <div className="space-y-4 p-4">
        <p>You are looking at the times of someone else.</p>
        <button className="btn w-full" onClick={() => setPerson(me)}>
          Back to my own time
        </button>
      </div>
    );
  }
  return nameAfterwards ? <NameAfterwards /> : <BigTimer />;
}

function BigTimer() {
  const running = useStore((s) => s.running);
  const hasTasks = useStore((s) => s.labels.length > 0);
  const colorOf = useProjectColor();
  const Question = hasTasks ? "h1" : "h2";
  const [label, setLabel] = useState("");

  const start = (text: string) => {
    if (!cleanLabel(text)) return;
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
        {running ? (
          <div
            className="text-white"
            style={{ backgroundColor: colorOf(running.label).area }}
          >
            <Totals />
            <RunningTimer
              key={running.id}
              entry={running}
              // while something new is typed, the keyboard needs the space
              small={label !== ""}
            />
          </div>
        ) : (
          <>
            <Totals />
            <div className="space-y-3 p-4">
              {!hasTasks && (
                <>
                  <h1 className="text-3xl font-bold">Start your first task</h1>
                  <p>
                    Type what you are working on and press play. When you
                    switch, start the next task, and the last one stops by
                    itself.
                  </p>
                </>
              )}
              <Question className="text-xl font-medium">
                What are you working on?
              </Question>
              {input}
              {!hasTasks && (
                <p>
                  Group tasks by project with a colon, as in{" "}
                  <b>garden: plant tulips</b>. A backup of an older version can
                  be imported under{" "}
                  <Link className="link" to="/more/backup">
                    More, Backup
                  </Link>
                  .
                </p>
              )}
            </div>
          </>
        )}
        <NeverStopped />
        <div className="px-4 pt-3">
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
      {running && (
        <div className="border-t border-[--chart-line] p-3">{input}</div>
      )}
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
      <button
        className="btn btn-primary"
        aria-label="Start"
        disabled={!cleanLabel(label)}
      >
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
      <div className="flex gap-2 px-4 py-3">
        <span className="min-w-0 grow truncate">{entry.label}</span>
        <span className="font-bold tabular-nums">{time}</span>
      </div>
    );
  }

  const start = DateTime.fromMillis(entry.start);
  const startedToday = start.hasSame(DateTime.fromMillis(now), "day");
  return (
    // a phone on its side has no room for the buttons below the time
    <div className="px-4 pb-5 pt-6 [@media(max-height:480px)]:flex [@media(max-height:480px)]:items-center [@media(max-height:480px)]:gap-6 [@media(max-height:480px)]:pt-1">
      <div className="min-w-0 grow">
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
      </div>
      <div className="mt-4 flex gap-2 [@media(max-height:480px)]:mt-0 [@media(max-height:480px)]:shrink-0 [@media(max-height:480px)]:flex-col">
        <button
          className="btn grow border-0 bg-white text-base text-gray-900 hover:bg-gray-100"
          onClick={() => endEntry(entry.id)}
        >
          <StopIcon className="w-5 fill-current" /> Stop
        </button>
        <button
          className="btn border-white bg-transparent text-white hover:border-white hover:bg-white/20"
          onClick={() => setForgot(true)}
        >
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
    <p className="px-4 pt-3 text-sm">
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
  const colorOf = useProjectColor();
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
      <h2 className="pb-1 text-lg font-bold">
        {running ? "Switch to" : "Continue"}
      </h2>
      {tasks.map(({ label }) => (
        <div key={label} className="flex items-center gap-3 py-1.5">
          <span
            className="h-8 w-1.5 shrink-0 rounded"
            style={{ backgroundColor: colorOf(label).mark }}
          />
          <span className="line-clamp-2 min-w-0 grow break-words font-medium">
            <TaskLabel label={label} />
          </span>
          {timeToday.has(label) && (
            <span className="shrink-0 whitespace-nowrap text-sm tabular-nums">
              {formatDuration(timeToday.get(label)!)}
            </span>
          )}
          <button
            className="btn btn-circle btn-sm h-11 w-11 border-0"
            aria-label={`Start ${label}`}
            onClick={() => startEntry(label)}
          >
            <PlayIcon
              className="w-5 fill-current"
              style={{ color: colorOf(label).mark }}
            />
          </button>
        </div>
      ))}
    </>
  );
}
