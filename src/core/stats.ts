// Totals per project and per period. A label like "website: relaunch: build"
// belongs to the projects "website" and "website: relaunch".
import { last, within, type Piece } from "./time";

/** Counted time of an entry, see `countOnce`. */
export type Work = Piece & { label: string };

const SEPARATOR = ": ";

/** Every level of a label: "a: b: c" gives "a", "a: b" and "a: b: c". */
export const levels = (label: string): string[] =>
  label
    .split(SEPARATOR)
    .map((_, i, parts) => parts.slice(0, i + 1).join(SEPARATOR));

/** "a: b: c" gives "c". */
export const lastLevel = (label: string): string =>
  last(label.split(SEPARATOR))!;

/** Without spaces around it, and without an unfinished level: "website: " is "website". */
export const cleanLabel = (typed: string) =>
  typed.trim().replace(/(\s*:)+$/, "");

/** Whether a label is the project itself or something in it. "" is everything. */
export const isIn = (label: string, project: string) =>
  project === "" || label === project || label.startsWith(project + SEPARATOR);

/** The label after `from`, a project or task, got the name `to`. */
export const renamed = (label: string, from: string, to: string) =>
  isIn(label, from) ? to + label.slice(from.length) : label;

export type ProjectTime = {
  /** full label, also for looking inside */
  path: string;
  /** last part of it */
  name: string;
  ms: number;
  /** there are sub-projects or tasks below it */
  hasMore: boolean;
  /** when it was last worked on */
  last: number;
};

const sum = (list: Piece[]) =>
  list.reduce((total, p) => total + p.end - p.start, 0);

/**
 * Time of everything directly below a project, most time first. Time that was
 * tracked on the project itself is one of the items, with the project's path.
 */
export function split(work: Work[], project = ""): ProjectTime[] {
  const depth = project === "" ? 0 : levels(project).length;
  const out = new Map<string, ProjectTime>();
  for (const w of work) {
    if (!isIn(w.label, project)) continue;
    const all = levels(w.label);
    const path = all[depth] ?? project;
    const item = out.get(path) ?? {
      path,
      name: lastLevel(path),
      ms: 0,
      hasMore: false,
      last: 0,
    };
    item.ms += w.end - w.start;
    item.hasMore ||= path !== project && all.length > depth + 1;
    item.last = Math.max(item.last, w.end);
    out.set(path, item);
  }
  return [...out.values()].sort(
    (a, b) => b.ms - a.ms || (a.path < b.path ? -1 : 1),
  );
}

export type Summary = {
  ms: number;
  /** calendar days with at least one minute of work */
  days: number;
  entries: number;
};

export function summary(work: Work[], days: Map<string, number>): Summary {
  return {
    ms: sum(work),
    days: [...days.values()].filter((ms) => ms >= 60_000).length,
    entries: new Set(work.map((w) => w.id)).size,
  };
}

// ---- periods ---------------------------------------------------------------------

export type Unit = "day" | "week" | "month" | "quarter" | "year";

/** From the start of the first day up to, but not including, `to`. */
export type Period = { from: number; to: number };

/** The day, week, … that contains `time`, or the one `steps` later. Weeks begin on Monday. */
export function periodOf(unit: Unit, time: number, steps = 0): Period {
  const d = new Date(time);
  const [year, month, day] = [d.getFullYear(), d.getMonth(), d.getDate()];
  const date = (y: number, m: number, d: number) => new Date(y, m, d).getTime();
  switch (unit) {
    case "day":
      return {
        from: date(year, month, day + steps),
        to: date(year, month, day + steps + 1),
      };
    case "week": {
      const monday = day - ((d.getDay() + 6) % 7) + 7 * steps;
      return {
        from: date(year, month, monday),
        to: date(year, month, monday + 7),
      };
    }
    case "month":
      return {
        from: date(year, month + steps, 1),
        to: date(year, month + steps + 1, 1),
      };
    case "quarter": {
      const first = month - (month % 3) + 3 * steps;
      return { from: date(year, first, 1), to: date(year, first + 3, 1) };
    }
    case "year":
      return {
        from: date(year + steps, 0, 1),
        to: date(year + steps + 1, 0, 1),
      };
  }
}

/** Splits a period into its days, weeks, … The first and last can be partial. */
export function parts(period: Period, unit: Unit): Period[] {
  const out: Period[] = [];
  let at = period.from;
  while (at < period.to) {
    const { to } = periodOf(unit, at);
    out.push({ from: at, to: Math.min(to, period.to) });
    at = to;
  }
  return out;
}

/** Time in each of the periods, which must be in order and not overlap. */
export function timeIn(work: Piece[], periods: Period[]): number[] {
  const sorted = [...work].sort((a, b) => a.start - b.start);
  let first = 0;
  return periods.map(({ from, to }) => {
    // pieces do not overlap, so their ends are in order too
    while (first < sorted.length && sorted[first]!.end <= from) first++;
    let ms = 0;
    for (let i = first; i < sorted.length && sorted[i]!.start < to; i++)
      ms += Math.min(sorted[i]!.end, to) - Math.max(sorted[i]!.start, from);
    return ms;
  });
}

export const inPeriod = (work: Work[], { from, to }: Period): Work[] =>
  within(work, from, to) as Work[];

/** Time in each hour of the clock, 0 to 23, added up over all days. */
export function timeOfDay(work: Piece[]): number[] {
  const hours = Array<number>(24).fill(0);
  for (const { start, end } of work)
    for (let at = start; at < end; ) {
      const d = new Date(at);
      // the next full hour; counted from the minutes, because the clock can jump
      const next =
        at +
        3_600_000 -
        d.getMinutes() * 60_000 -
        d.getSeconds() * 1000 -
        d.getMilliseconds();
      hours[d.getHours()]! += Math.min(next, end) - at;
      at = next;
    }
  return hours;
}

export type Block = Work & {
  /** where it lies in the day, in minutes on the clock */
  top: number;
  minutes: number;
};

/** What a calendar shows on each day of a period. Work past midnight has a block on both days. */
export function calendar(work: Work[], period: Period): Block[][] {
  return parts(period, "day").map((day) =>
    inPeriod(work, day).map((w) => {
      const d = new Date(w.start);
      const top = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
      // on the day when the clocks go back, the last hour would not fit
      const minutes = Math.min((w.end - w.start) / 60_000, 24 * 60 - top);
      return { ...w, top, minutes };
    }),
  );
}

// ---- pie -----------------------------------------------------------------------------

export type Slice = {
  /** missing for the rest, which has many small items */
  path?: string;
  name: string;
  ms: number;
  /** 0, 1, 2, … for the colour; -1 for the rest */
  color: number;
};

/** How many colours there are for projects. */
const COLORS = 8;

/**
 * A colour for everything directly below a project, by its path. They are given
 * out in the order of first use and not by size, so that a project keeps its
 * colour while others grow. With more than eight, colours repeat.
 */
export function colorsOf(work: Work[], project = ""): Map<string, number> {
  const depth = project === "" ? 0 : levels(project).length;
  const first = new Map<string, number>();
  for (const { label, start } of work) {
    if (!isIn(label, project)) continue;
    const path = levels(label)[depth] ?? project;
    first.set(path, Math.min(start, first.get(path) ?? Infinity));
  }
  return new Map(
    [...first]
      .sort(([a, s], [b, t]) => s - t || (a < b ? -1 : 1))
      .map(([path], i) => [path, i % COLORS]),
  );
}

/**
 * The biggest items as slices and one for the rest. No two of them look the
 * same: if they have the same colour, the smaller one gets a free one.
 */
export function slices(
  items: ProjectTime[],
  wanted: Map<string, number>,
  max = COLORS - 1,
): Slice[] {
  const byTime = [...items].sort((a, b) => b.ms - a.ms);
  // a rest of one item can just as well be shown itself
  const shown = byTime.slice(0, byTime.length === max + 1 ? max + 1 : max);

  const colors = new Map<string, number>();
  const free = new Set(Array.from({ length: max + 1 }, (_, i) => i));
  for (const { path } of shown) {
    const color = wanted.get(path);
    if (color !== undefined && free.delete(color)) colors.set(path, color);
  }
  for (const { path } of shown)
    if (!colors.has(path)) {
      const [color] = free;
      free.delete(color!);
      colors.set(path, color!);
    }

  const out: Slice[] = shown.map(({ path, name, ms }) => ({
    path,
    name,
    ms,
    color: colors.get(path)!,
  }));
  const rest = byTime.slice(shown.length);
  if (rest.length)
    out.push({
      name: `${rest.length} others`,
      ms: rest.reduce((total, r) => total + r.ms, 0),
      color: -1,
    });
  return out;
}

/** For each slice, how much of its time is in each of the periods, see `timeIn`. */
export function slicesIn(
  work: Work[],
  slices: Slice[],
  project: string,
  periods: Period[],
): number[][] {
  const depth = project === "" ? 0 : levels(project).length;
  const known = new Map(slices.map(({ path }, i) => [path, i]));
  const rest = known.get(undefined);
  const lists: Work[][] = slices.map(() => []);
  for (const w of work) {
    if (!isIn(w.label, project)) continue;
    const i = known.get(levels(w.label)[depth] ?? project) ?? rest;
    if (i !== undefined) lists[i]!.push(w);
  }
  return lists.map((list) => timeIn(list, periods));
}

// ---- goals -------------------------------------------------------------------------

/**
 * How a monthly goal is going. `expected` is the part of the goal that the
 * weekdays up to and including today make up, so it is the whole goal once the
 * month is over.
 */
export function goalProgress(
  goal: number,
  done: number,
  month: Period,
  now: number,
): { left: number; expected: number } {
  const to = Math.min(month.to, periodOf("day", now).to);
  return {
    left: goal - done,
    expected: goalFor(goal, { from: month.from, to }),
  };
}

/**
 * What a monthly goal adds up to between two times, when the weekdays of each
 * month share it equally. Weekdays that are only partly inside count as a whole.
 */
export function goalFor(goal: number, { from, to }: Period): number {
  if (from >= to) return 0;
  const first = periodOf("month", from).from;
  let sum = 0;
  for (const month of parts({ from: first, to }, "month")) {
    const { from: start, to: end } = periodOf("month", month.from);
    const weekdays = parts({ from: start, to: end }, "day").filter((day) => {
      const weekday = new Date(day.from).getDay();
      return weekday !== 0 && weekday !== 6;
    });
    const counted = weekdays.filter((day) => day.to > from && day.from < to);
    sum += (goal * counted.length) / weekdays.length;
  }
  return sum;
}

// ---- typing labels --------------------------------------------------------------------

/**
 * Completions for a label that is being typed. The level being typed comes
 * first: "web" suggests the project "website", "website: " what is in it. Then
 * known labels that contain the text somewhere. `labels` are the known ones,
 * last used first.
 */
export function suggest(labels: string[], typed: string, max = 8): string[] {
  const text = typed.trimStart().toLowerCase();
  const depth = text.split(SEPARATOR).length;
  const out = new Set<string>();
  for (const label of labels) {
    const all = levels(label);
    const level = all[depth - 1];
    if (text && level?.toLowerCase().startsWith(text))
      // the separator shows that there is more, and invites to go on
      out.add(all.length > depth ? level + SEPARATOR : level);
  }
  for (const label of labels)
    if (label.toLowerCase().includes(text.trim())) out.add(label);
  out.delete(typed);
  return [...out].slice(0, max);
}
