import { DateTime } from "luxon";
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

export function getMonthsOfEntry(
  entry: TaskEntry,
): { month: number; year: number }[] {
  const start = DateTime.fromMillis(entry.start);
  const startMonth: { month: number; year: number } = {
    month: start.month,
    year: start.year,
  };
  let endMonth: { month: number; year: number } | null = null;
  if (entry.end) {
    const end = DateTime.fromMillis(entry.end);
    if (startMonth.month === end.month && startMonth.year === end.year) {
      return [startMonth];
    } else {
      return [startMonth, { month: end.month, year: end.year }];
    }
  } else {
    return [startMonth];
  }
}
