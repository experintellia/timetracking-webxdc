import { StopIcon } from "@heroicons/react/24/outline";
import { DateTime } from "luxon";
import { useEffect, useState } from "react";
import { endEntry, nameTime, startDay, useStore } from "../store";
import { formatDuration } from "../util";
import { AlertDialog } from "./AlertDialog";
import { QuickStats } from "./TrackPageStats";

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
  const labels = useStore((s) => s.labels);
  const entries = useStore((s) => s.entries);
  const hideStats = localStorage.getItem("hide_track_page_stats") === "true";

  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [since]);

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

  const typed = label.trim().toLowerCase();
  const suggestions = labels.filter((l) =>
    l.label.toLowerCase().includes(typed),
  );
  const startOfDay = DateTime.fromMillis(now).startOf("day").toMillis();
  const today = entries.filter(
    (e) => !e.deleted && (e.end ?? e.start) > startOfDay,
  );

  return (
    <div className="flex h-full flex-col">
      {!hideStats && (
        <div className="self-center">
          <QuickStats />
        </div>
      )}

      {running ? (
        <div className="flex items-center p-3">
          <p className="grow">
            The timer for “{running.label}” is running since{" "}
            {showTime(running.start)}. Stop it, then name what comes after it.
          </p>
          <button
            className="btn btn-error"
            onClick={() => endEntry(running.id)}
          >
            <StopIcon className="w-5" /> Stop
          </button>
        </div>
      ) : (
        <form
          className="space-y-3 p-3"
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
              <div className="text-3xl font-bold tabular-nums">
                {since === undefined ? "–" : formatDuration(now - since)}
              </div>
            </div>
            <label className="flex items-center text-sm">
              <span className="pr-2">Since</span>
              <input
                type="time"
                aria-label="since"
                className="input input-bordered input-sm"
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
            <button className="btn btn-sm grow" disabled={!label.trim()}>
              Save
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => name(label.trim() || "Break", true)}
            >
              Break
            </button>
            <button
              type="button"
              className="btn btn-sm"
              title="Leaves the time before without a name"
              onClick={() => startDay()}
            >
              {since === undefined ? "Start day" : "Start from now"}
            </button>
          </div>
        </form>
      )}

      <div className="grow overflow-y-auto overscroll-contain px-3">
        {!running && suggestions.length > 0 && (
          <>
            <h2 className="pt-2 font-medium">Same as before</h2>
            <div className="flex flex-wrap gap-2 py-2">
              {suggestions.slice(0, 12).map(({ label }) => (
                <button
                  key={label}
                  className="entries-page-entry-btn max-w-full truncate"
                  onClick={() => name(label)}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
        {today.length > 0 && <h2 className="pt-2 font-medium">Today</h2>}
        {[...today].reverse().map((e) => (
          <div key={e.id} className="entries-page-entry flex py-1">
            <span className={`grow ${e.is_break ? "opacity-60" : ""}`}>
              {e.label}
              {e.is_break && e.label !== "Break" && " (break)"}
            </span>
            <span className="shrink-0 whitespace-nowrap pl-2 tabular-nums">
              {showTime(e.start)} – {e.end ? showTime(e.end) : "…"}
            </span>
          </div>
        ))}
      </div>
      {error && <AlertDialog message={error} onClose={() => setError(null)} />}
    </div>
  );
}
