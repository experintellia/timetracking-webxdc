import type { Period, Slice, Unit } from "../../core";
import { formatDuration } from "../../util";
import { colorOf } from "./Pie";
import { describeBar, describePeriod } from "./period";

const HOUR = 3_600_000;

/** A round number of hours at or above the longest bar. */
export function scaleTop(max: number): number {
  const hours = max / HOUR;
  for (const step of [1, 2, 4, 8, 12, 16, 24]) if (hours <= step) return step;
  const size = 10 ** Math.floor(Math.log10(hours));
  return [1, 2, 3, 4, 5, 6, 8, 10].find((n) => n * size >= hours)! * size;
}

/** Labels that fit next to each other: all of them, or every few. */
export function barLabels(bars: Period[], unit: Unit): string[] {
  const every = Math.ceil(bars.length / 12);
  return bars.map((bar, i) => {
    if (unit === "day" && bars.length > 7) {
      const day = new Date(bar.from).getDate();
      return day % 5 === 0 ? String(day) : "";
    }
    return i % every === 0 ? describeBar(bar, unit) : "";
  });
}

/** Columns with the time of each part of a period. Tapping one selects it. */
export function Bars({
  bars,
  times,
  stacks,
  slices,
  selectedSlice,
  unit,
  selected,
  onSelect,
}: {
  bars: Period[];
  times: number[];
  /** the times of each slice */
  stacks: number[][];
  slices: Slice[];
  /** the others are paler then */
  selectedSlice: number | null;
  unit: Unit;
  selected: number | null;
  onSelect: (index: number | null) => void;
}) {
  const top = scaleTop(Math.max(...times));
  const labels = barLabels(bars, unit);

  return (
    <div className="chart pt-2">
      <div className="relative ml-10 mt-2 flex h-36 items-end border-b border-[--chart-line]">
        {[1, 0.5].map((part) => (
          <div
            key={part}
            className="pointer-events-none absolute inset-x-0 border-t border-[--chart-line]"
            style={{ top: `${(1 - part) * 100}%` }}
          >
            <span className="absolute -top-2 right-full whitespace-nowrap pr-1 text-xs text-[--chart-muted]">
              {top * part} h
            </span>
          </div>
        ))}
        {bars.map((bar, i) => (
          <button
            key={bar.from}
            className="relative flex h-full min-w-0 flex-1 items-end justify-center"
            aria-label={`${describePeriod(bar, unit)}: ${formatDuration(times[i])}`}
            aria-pressed={selected === i}
            title={`${describePeriod(bar, unit)}: ${formatDuration(times[i])}`}
            onClick={() => onSelect(selected === i ? null : i)}
          >
            <span
              className="flex w-full max-w-[24px] flex-col-reverse overflow-hidden rounded-t"
              style={{
                height: `${(times[i] / HOUR / top) * 100}%`,
                minHeight: times[i] > 0 ? 2 : 0,
                marginInline: 1,
                opacity: selected === null || selected === i ? 1 : 0.4,
              }}
            >
              {slices.map(({ color }, s) => (
                <span
                  key={s}
                  className="shrink-0 border-t border-[--chart-surface] last:border-t-0"
                  style={{
                    height: `${(stacks[s][i] / times[i]) * 100}%`,
                    display: stacks[s][i] > 0 ? undefined : "none",
                    background: colorOf(color),
                    opacity:
                      selectedSlice === null || selectedSlice === s ? 1 : 0.25,
                  }}
                />
              ))}
            </span>
          </button>
        ))}
      </div>
      <div
        className="ml-10 flex text-xs text-[--chart-muted]"
        aria-hidden="true"
      >
        {bars.map((bar, i) => (
          <span
            key={bar.from}
            className="flex min-w-0 flex-1 justify-center whitespace-nowrap"
          >
            <span>{labels[i]}</span>
          </span>
        ))}
      </div>
      {/* the names, and the time of each one in the chosen bar */}
      {(slices.length > 1 || selected !== null) && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-3 text-sm">
          {slices.map(
            ({ name, color }, s) =>
              (selected === null || stacks[s][selected] > 0) && (
                <li key={s} className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: colorOf(color) }}
                  />
                  <span className="min-w-0 break-words">
                    {name}
                    {selected !== null && (
                      <span className="text-[--chart-muted]">
                        {" "}
                        {formatDuration(stacks[s][selected])}
                      </span>
                    )}
                  </span>
                </li>
              ),
          )}
        </ul>
      )}
    </div>
  );
}
