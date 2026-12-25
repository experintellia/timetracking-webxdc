import { TaskEntry } from "./store";

function inRange(point: number, start: number, end: number) {
  return point >= start && point <= end;
}

export function isEntryTouchingTimeframe(
  entry: TaskEntry,
  start: number,
  end: number,
) {
  // {} is timeframe, [] is entry
  // yes
  // [{]} end inside
  // {[]} both inside
  // {[}] start inside
  // [{}] timeframe inside
  // no
  // [] {} non inside
  // {} [] none inside
  const start_is_inside = inRange(entry.start, start, end);
  if (entry.end) {
    const is_timeframe_inside =
      inRange(start, entry.start, entry.end) ||
      inRange(end, entry.start, entry.end);
    return (
      start_is_inside || inRange(entry.end, start, end) || is_timeframe_inside
    );
  } else {
    return start_is_inside || entry.start < start;
  }
}

/** get all entries that touch a timeframe */
export function getEntriesTouchingTimeframe(
  entries: TaskEntry[],
  start: number,
  end: number,
) {
  return entries.filter((entry) => isEntryTouchingTimeframe(entry, start, end));
}

type Month = { month: number; year: number };

const monthOf = (time: number): Month => {
  const d = new Date(time);
  return { month: d.getMonth() + 1, year: d.getFullYear() };
};

/** The months in which an entry starts and ends. */
export function getMonthsOfEntry({ start, end }: TaskEntry): Month[] {
  const first = monthOf(start);
  if (!end) return [first];
  const last = monthOf(end);
  return first.month === last.month && first.year === last.year
    ? [first]
    : [first, last];
}

const MINUTE = 60_000;

/**
 * The latest time today that has no entry yet, for adding a forgotten one. It
 * ends now, or at the start of what was tracked since. Before the first entry
 * of the day it is one hour.
 */
export function lastFreeTime(
  entries: TaskEntry[],
  now: number,
): { start: number; end: number } {
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const endOf = (entry: TaskEntry) => Math.min(entry.end ?? now, now);
  const today = entries
    .filter((e) => !e.deleted && e.start < now && endOf(e) >= midnight)
    .sort((a, b) => endOf(b) - endOf(a));
  let end = now;
  for (const entry of today) {
    // the fields know no seconds, so less than a minute is not a gap
    if (end - endOf(entry) >= MINUTE) return { start: endOf(entry), end };
    end = Math.min(end, entry.start);
  }
  return { start: end - 60 * MINUTE, end };
}
