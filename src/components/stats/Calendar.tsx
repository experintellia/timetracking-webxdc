import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  calendar,
  lastLevel,
  levels,
  parts,
  type Block,
  type Period,
  type Slice,
  type Work,
} from "../../core";
import { formatDuration } from "../../util";
import { colorOf } from "./Pie";
import { describePeriod } from "./period";

const showTime = (time: number) =>
  new Date(time).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });

/** What was done when, on one day or side by side for a week. */
export function Calendar({
  work,
  period,
  project,
  slices,
  canEdit,
  onOpenDay,
}: {
  work: Work[];
  period: Period;
  /** what is open now, "" for everything */
  project: string;
  /** of the pie, for the colours */
  slices: Slice[];
  canEdit: boolean;
  onOpenDay: (time: number) => void;
}) {
  const days = useMemo(() => parts(period, "day"), [period.from, period.to]);
  const blocks = useMemo(
    () => calendar(work, period),
    [work, period.from, period.to],
  );
  // an entry can have several blocks
  const [selected, setSelected] = useState<Block | null>(null);

  const single = days.length === 1;
  const all = blocks.flat();
  // only the hours that are used, but not fewer than six
  const lastHour = Math.max(
    6,
    ...all.map((b) => Math.ceil((b.top + b.minutes) / 60)),
  );
  const firstHour = Math.min(
    lastHour - 6,
    ...all.map((b) => Math.floor(b.top / 60)),
  );
  const pixels = single ? 48 : 32; // per hour
  const hours = Array.from(
    { length: lastHour - firstHour + 1 },
    (_, i) => firstHour + i,
  );

  const colors = new Map(slices.map((s) => [s.path, s.color]));
  const depth = project === "" ? 0 : levels(project).length;
  const colorFor = (label: string) =>
    colorOf(colors.get(levels(label)[depth] ?? project) ?? -1);
  const nameOf = (label: string) => {
    // a week has no room for the projects, but they have colors
    if (!single) return lastLevel(label);
    return project && label !== project
      ? label.slice(project.length + 2)
      : label;
  };

  return (
    <div className="chart px-3 py-2">
      <h2 className="font-medium">Calendar</h2>
      {!single && (
        <div className="ml-10 flex text-xs">
          {days.map(({ from }) => (
            <button
              key={from}
              className="min-w-0 flex-1 py-1 text-[--chart-muted] underline"
              aria-label={`Open ${describePeriod({ from, to: from }, "day")}`}
              onClick={() => onOpenDay(from)}
            >
              {new Date(from).toLocaleDateString(undefined, {
                weekday: "narrow",
              })}{" "}
              {new Date(from).getDate()}
            </button>
          ))}
        </div>
      )}
      <div
        className="relative mt-2 flex pl-10"
        style={{ height: (lastHour - firstHour) * pixels }}
      >
        {hours.map((hour) => (
          <div
            key={hour}
            className="pointer-events-none absolute left-10 right-0 border-t border-[--chart-line]"
            style={{ top: (hour - firstHour) * pixels }}
          >
            <span className="absolute -top-2 right-full pr-1 text-xs tabular-nums text-[--chart-muted]">
              {hour}:00
            </span>
          </div>
        ))}
        {blocks.map((list, i) => (
          <div
            key={days[i].from}
            className="relative min-w-0 flex-1 border-l border-[--chart-line]"
          >
            {list.map((block) => {
              const height = (block.minutes / 60) * pixels;
              const times = `${showTime(block.start)} – ${showTime(block.end)}`;
              const isSelected =
                selected?.id === block.id && selected.start === block.start;
              return (
                <button
                  key={block.start}
                  className={`absolute left-px flex w-[calc(100%-2px)] items-start overflow-hidden rounded-sm bg-[--chart-surface] text-start ${isSelected ? "z-10 outline outline-2" : ""}`}
                  style={{
                    top: (block.top / 60 - firstHour) * pixels,
                    height: Math.max(3, height - 1),
                  }}
                  title={`${block.label}, ${times}`}
                  aria-label={`${block.label}, ${times}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelected(isSelected ? null : block)}
                >
                  <span
                    className="absolute inset-0 opacity-30"
                    style={{
                      background: colorFor(block.label),
                    }}
                  />
                  <span
                    className="absolute inset-y-0 left-0 w-1"
                    style={{ background: colorFor(block.label) }}
                  />
                  {height >= 15 && (
                    <span
                      className={`relative block overflow-hidden break-words pl-1.5 pr-0.5 leading-tight ${single ? "text-sm" : "text-[0.625rem]"}`}
                    >
                      {nameOf(block.label)}
                      {single && height >= 36 && (
                        <span className="block text-xs">{times}</span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {selected && (
        <p
          className="sticky bottom-0 z-20 mt-2 flex gap-2 bg-[--chart-surface] py-2 text-sm"
          role="status"
        >
          <span className="min-w-0 grow break-words">
            <b>{selected.label}</b>
            <br />
            {describePeriod(
              { from: selected.start, to: selected.end },
              "day",
            )}, {showTime(selected.start)} – {showTime(selected.end)},{" "}
            {formatDuration(selected.end - selected.start)}
          </span>
          {canEdit && (
            <Link
              className="shrink-0 underline"
              to={`/entries/${encodeURIComponent(selected.id)}`}
            >
              Edit
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
