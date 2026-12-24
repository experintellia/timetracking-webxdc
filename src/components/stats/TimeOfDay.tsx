import { useMemo } from "react";
import { timeOfDay, type Work } from "../../core";
import { formatDuration } from "../../util";

const HOUR = 3_600_000;

/** At which hours work happened: a full column means every worked day. */
export function TimeOfDay({ work, days }: { work: Work[]; days: number }) {
  const hours = useMemo(() => timeOfDay(work), [work]);
  if (!days) return null;
  return (
    <div className="chart px-3 py-2">
      <h2 className="font-medium">Time of day</h2>
      <p className="text-sm text-[--chart-muted]">
        Average per worked day, for each hour
      </p>
      <div className="mt-2 flex h-16 items-end border-b border-[--chart-line]">
        {hours.map((ms, hour) => {
          const average = ms / days;
          return (
            <div
              key={hour}
              className="flex h-full flex-1 items-end px-px"
              title={`${hour}:00 to ${hour + 1}:00: ${formatDuration(average)}`}
            >
              <div
                className="w-full rounded-t bg-[--chart-1]"
                style={{ height: `${Math.min(1, average / HOUR) * 100}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="relative h-4 text-xs text-[--chart-muted]">
        {[0, 6, 12, 18, 24].map((hour) => (
          <span
            key={hour}
            className="absolute"
            style={{
              left: `${(hour / 24) * 100}%`,
              transform: `translateX(-${(hour / 24) * 100}%)`,
            }}
          >
            {hour}:00
          </span>
        ))}
      </div>
    </div>
  );
}
