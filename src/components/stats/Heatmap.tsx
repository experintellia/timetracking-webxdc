import { useEffect, useMemo, useRef, useState } from "react";
import {
  dayOf,
  parts,
  periodOf,
  timeIn,
  weekOf,
  type Period,
  type Work,
} from "../../core";
import { formatDuration } from "../../util";
import { describePeriod } from "./period";

const HOUR = 3_600_000;
/** Up to how many hours each shade goes. The last one is for everything above. */
const LIMITS = [2, 4, 6, 8];
const CELL = 13;
const LEFT = 26;
const TOP = 14;

export const shade = (ms: number) => {
  if (ms < 60_000) return "var(--chart-empty)";
  const step = LIMITS.findIndex((hours) => ms <= hours * HOUR);
  return `var(--chart-heat-${(step < 0 ? LIMITS.length : step) + 1})`;
};

/** 0 is Monday. */
export const weekday = (time: number) => (new Date(time).getDay() + 6) % 7;

/** How much was worked on each day of a year. */
export function Heatmap({
  work,
  year,
  shown,
  onOpenWeek,
}: {
  work: Work[];
  /** the whole calendar year */
  year: Period;
  /** the period that is chosen above; the map scrolls to its end */
  shown: Period;
  onOpenWeek: (time: number) => void;
}) {
  const { from, to } = year;
  const { days, times } = useMemo(() => {
    const days = parts({ from, to }, "day");
    return { days, times: timeIn(work, days) };
  }, [work, from, to]);
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => setSelected(null), [from, work]);

  const offset = weekday(from);
  const x = (i: number) => LEFT + Math.floor((i + offset) / 7) * CELL;
  const width = x(days.length - 1) + CELL;

  const scroller = useRef<HTMLDivElement>(null);
  const end = Math.min(shown.to, Date.now());
  const last = days.filter((d) => d.from < end).length - 1;
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollLeft = x(last) + 3 * CELL - element.clientWidth;
  }, [last, from]);

  return (
    <div className="chart px-3 py-2">
      <h2 className="font-medium">{new Date(from).getFullYear()} day by day</h2>
      <div ref={scroller} className="overflow-x-auto">
        <svg
          width={width}
          height={TOP + 7 * CELL}
          className="mx-auto block text-[10px]"
          fill="var(--chart-muted)"
          role="img"
          aria-label={`Time per day in ${new Date(from).getFullYear()}, ${formatDuration(times.reduce((a, b) => a + b, 0))} in total`}
        >
          {[0, 2, 4].map((day) => (
            <text key={day} x={0} y={TOP + day * CELL + 10}>
              {new Date(2024, 0, 1 + day).toLocaleDateString(undefined, {
                weekday: "short",
              })}
            </text>
          ))}
          {days.map((day, i) => {
            const date = new Date(day.from);
            const label = `${describePeriod(day, "day")}: ${formatDuration(times[i])}`;
            return (
              <g key={day.from}>
                {date.getDate() === 1 && (
                  <text x={x(i)} y={10}>
                    {date.toLocaleDateString(undefined, { month: "short" })}
                  </text>
                )}
                <rect
                  x={x(i) + 1}
                  y={TOP + weekday(day.from) * CELL + 1}
                  width={CELL - 2}
                  height={CELL - 2}
                  rx={2}
                  fill={shade(times[i])}
                  stroke={selected === i ? "currentColor" : "none"}
                  strokeWidth={2}
                  onClick={() => setSelected(selected === i ? null : i)}
                >
                  <title>{label}</title>
                </rect>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="flex min-h-8 items-center text-sm">
        {selected !== null ? (
          <>
            <span className="grow" role="status">
              {describePeriod(days[selected], "day")}:{" "}
              {formatDuration(times[selected])}
            </span>
            <button
              className="underline"
              onClick={() => onOpenWeek(days[selected].from)}
            >
              Open week {weekOf(dayOf(days[selected].from)).week}
            </button>
          </>
        ) : (
          <span
            className="flex items-center gap-1 text-xs text-[--chart-muted]"
            aria-hidden="true"
          >
            {[...LIMITS, null].map((hours, i) => (
              <span key={i} className="flex items-center gap-1 pr-1">
                <span
                  className="block h-2.5 w-2.5 rounded-sm"
                  style={{ background: `var(--chart-heat-${i + 1})` }}
                />
                {hours === null
                  ? `over ${LIMITS[LIMITS.length - 1]} h`
                  : `to ${hours} h`}
              </span>
            ))}
          </span>
        )}
      </div>
    </div>
  );
}
