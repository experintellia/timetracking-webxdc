import { StopIcon } from "@heroicons/react/24/outline";
import { DateTime } from "luxon";
import { useEffect, useState } from "react";
import { cleanLabel } from "../core";
import { endEntry, nameTime, startDay, useStore } from "../store";
import { useNow } from "../useNow";
import { formatDuration } from "../util";
import { LabelSuggestions } from "./LabelSuggestions";
import { AlertDialog } from "./AlertDialog";
import { useProjectColor } from "./projectColor";
import { TaskLabel } from "./TaskLabel";
import { Totals } from "./Totals";

const showTime = (time: number) =>
  DateTime.fromMillis(time).toLocaleString(DateTime.TIME_SIMPLE);

/** The given clock time today, or yesterday if that is still to come. */
export function lastTimeAt(clock: string, now: number): number | undefined {
  const [hour, minute] = clock.split(":").map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return;
  const today = DateTime.fromMillis(now).startOf("day").set({ hour, minute });
  return (
    today.toMillis() <= now ? today : today.minus({ days: 1 })
  ).toMillis();
}

/** Track page for people who say what they did when they are done. */
export function NameAfterwards() {
  const running = useStore((s) => s.running);
  const since = useStore((s) => s.unnamedSince);
  const entries = useStore((s) => s.entries);

  const colorOf = useProjectColor();
  const now = useNow();

  const [label, setLabel] = useState("");
  // what the user typed as the start, instead of `since`
  const [typedStart, setTypedStart] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setTypedStart(null), [since]);

  const name = (text: string, isBreak = false) => {
    const start = typedStart ? lastTimeAt(typedStart, Date.now()) : since;
    try {
      if (start === undefined) throw new Error("Enter when you started.");
      nameTime(text, start, isBreak);
      setLabel("");
      setTypedStart(null);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  };

  const startOfDay = DateTime.fromMillis(now).startOf("day").toMillis();
  const today = entries.filter(
    (e) => !e.deleted && (e.end ?? e.start) > startOfDay,
  );

  return (
    <div className="flex h-full flex-col">
      <Totals />

      {running ? (
        <div className="flex items-center gap-3 p-4">
          <p className="grow">
            The timer for “{running.label}” is running since{" "}
            {showTime(running.start)}. Stop it, then name what comes after it.
          </p>
          <button className="btn" onClick={() => endEntry(running.id)}>
            <StopIcon className="w-5" /> Stop
          </button>
        </div>
      ) : (
        <form
          className="space-y-3 p-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            name(label);
          }}
        >
          <div className="flex items-end">
            <div className="grow">
              <div className="text-sm">
                {since === undefined ? "Your day has not started" : "Unnamed"}
              </div>
              <div className="text-4xl font-bold tabular-nums">
                {since === undefined ? "–" : formatDuration(now - since)}
              </div>
            </div>
            <label className="flex items-center text-sm">
              <span className="pr-2">Since</span>
              <input
                type="time"
                aria-label="since"
                className="input input-bordered"
                value={
                  typedStart ??
                  (since === undefined
                    ? ""
                    : DateTime.fromMillis(since).toFormat("HH:mm"))
                }
                onChange={(ev) => setTypedStart(ev.target.value || null)}
              />
            </label>
          </div>
          <input
            type="text"
            className="input input-bordered w-full"
            placeholder="What did you do?"
            aria-label="What did you do?"
            value={label}
            onChange={(ev) => setLabel(ev.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-primary grow"
              disabled={!cleanLabel(label)}
            >
              Save
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => name(cleanLabel(label) || "Break", true)}
            >
              Break
            </button>
            <button
              type="button"
              className="btn"
              title="Leaves the time before without a name"
              onClick={() => startDay()}
            >
              {since === undefined ? "Start day" : "Start from now"}
            </button>
          </div>
        </form>
      )}

      <div className="grow overflow-y-auto overscroll-contain px-4">
        {!running && (
          <LabelSuggestions
            typed={label}
            max={12}
            // a project alone is not finished yet, anything else is saved at once
            onPick={(text) =>
              text.endsWith(": ") ? setLabel(text) : name(text)
            }
          />
        )}
        {today.length > 0 && (
          <h2 className="pb-1 pt-4 text-lg font-bold">Today</h2>
        )}
        {[...today].reverse().map((e) => (
          <div
            key={e.id}
            className="flex items-center gap-3 border-t border-[--chart-line] py-2"
          >
            <span
              className="w-1.5 shrink-0 self-stretch rounded"
              style={{
                backgroundColor: e.is_break
                  ? "var(--chart-rest)"
                  : colorOf(e.label).mark,
              }}
            />
            <span
              className={`min-w-0 grow break-words ${e.is_break ? "opacity-80" : "font-medium"}`}
            >
              {e.is_break ? e.label : <TaskLabel label={e.label} />}
              {e.is_break && e.label !== "Break" && " (break)"}
            </span>
            <span className="shrink-0 whitespace-nowrap text-sm tabular-nums">
              {showTime(e.start)} – {e.end ? showTime(e.end) : "…"}
            </span>
          </div>
        ))}
      </div>
      {error && <AlertDialog message={error} onClose={() => setError(null)} />}
    </div>
  );
}
