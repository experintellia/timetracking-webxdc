// Time rules. Days, weeks and clock changes follow the time zone of the device.

export type Span = { id: string; start: number; end: number };

/** Time that counts for each entry. An entry has several pieces if another one lies inside it. */
export type Piece = Span;

/**
 * Counts shared time once, for the entry that started last. If one entry lies
 * inside another, the inner one gets the shared time and the outer one the rest.
 */
export function countOnce(entries: Span[]): Piece[] {
  const sorted = entries
    .filter((e) => e.end > e.start)
    // of two that start together, the shorter one is the inner one
    .sort(
      (a, b) => a.start - b.start || b.end - a.end || (a.id < b.id ? -1 : 1),
    );
  const pieces: Piece[] = [];
  const stack: Span[] = []; // the last one counts right now
  let at = -Infinity;
  const runUntil = (time: number) => {
    let top;
    while ((top = last(stack)) && at < time) {
      const end = Math.min(top.end, time);
      if (end > at) pieces.push({ id: top.id, start: at, end });
      at = Math.max(at, end);
      if (top.end <= at) stack.pop();
    }
    at = time;
  };
  for (const e of sorted) {
    runUntil(e.start);
    stack.push(e);
  }
  runUntil(Infinity);
  return pieces;
}

/** Like `at(-1)`, which older phones do not have. */
export const last = <T>(list: readonly T[]): T | undefined =>
  list[list.length - 1];

export type Overlap = { a: string; b: string; ms: number };

/** Every pair of entries that share time. */
export function overlaps(entries: Span[]): Overlap[] {
  const sorted = entries
    .filter((e) => e.end > e.start)
    .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
  const out: Overlap[] = [];
  let active: Span[] = [];
  for (const e of sorted) {
    active = active.filter((a) => a.end > e.start);
    for (const a of active)
      out.push({ a: a.id, b: e.id, ms: Math.min(a.end, e.end) - e.start });
    active.push(e);
  }
  return out;
}

export const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-24" */
export function dayOf(time: number): string {
  const d = new Date(time);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Start of the day after the one that contains `time`. */
export function nextDay(time: number): number {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** Clock time on a day. Correct on days when the clocks change, unlike adding hours to midnight. */
export function clockTime(day: string, hours: number, minutes: number): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d, hours, minutes).getTime();
}

/** Working past midnight still belongs to the evening before. */
const NEW_DAY_AT = 4;

/** When the working day that contains `time` began, as far as the clock is concerned. */
export function workDayOf(time: number): number {
  const d = new Date(time);
  if (d.getHours() < NEW_DAY_AT) d.setDate(d.getDate() - 1);
  return d.setHours(NEW_DAY_AT, 0, 0, 0);
}

/** Cuts pieces at midnight and adds them up per day. */
export function perDay(pieces: Piece[]): Map<string, number> {
  const days = new Map<string, number>();
  for (const p of pieces) {
    let start = p.start;
    while (start < p.end) {
      const end = Math.min(p.end, nextDay(start));
      const day = dayOf(start);
      days.set(day, (days.get(day) ?? 0) + end - start);
      start = end;
    }
  }
  return days;
}

/** Cuts pieces to a time range. */
export function within(pieces: Piece[], from: number, to: number): Piece[] {
  return pieces
    .map((p) => ({
      ...p,
      start: Math.max(p.start, from),
      end: Math.min(p.end, to),
    }))
    .filter((p) => p.end > p.start);
}

/** ISO week. Its year can differ from the calendar year around New Year. */
export function weekOf(day: string): { year: number; week: number } {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  // UTC, so that clock changes play no role
  const date = new Date(Date.UTC(y, m - 1, d));
  // the Thursday of a week decides which year the week belongs to
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
  const year = date.getUTCFullYear();
  const days = (date.getTime() - Date.UTC(year, 0, 1)) / 86_400_000;
  return { year, week: Math.floor(days / 7) + 1 };
}

/** The same day in another week, for example `addWeeks(today, -1)`. */
export function addWeeks(day: string, weeks: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 7 * weeks)).toISOString().slice(0, 10);
}
