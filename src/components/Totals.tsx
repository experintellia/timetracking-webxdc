import { periodOf, timeIn } from "../core";
import { useStore } from "../store";
import { formatDuration } from "../util";

/** How much was tracked today and this week, unless the user hides it in the options. */
export function Totals() {
  const work = useStore((s) => s.work);
  if (localStorage.getItem("hide_track_page_stats") === "true") return null;
  const now = Date.now();
  // one at a time, because today is a part of this week
  const [today] = timeIn(work, [periodOf("day", now)]);
  const [week] = timeIn(work, [periodOf("week", now)]);
  return (
    <div className="flex justify-between gap-2 px-4 pt-4 text-sm tabular-nums">
      <span className="font-medium">Today {formatDuration(today)}</span>
      <span>This week {formatDuration(week)}</span>
    </div>
  );
}
