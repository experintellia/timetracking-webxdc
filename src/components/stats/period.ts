import { dayOf, periodOf, weekOf, type Period, type Unit } from "../../core";

export type Choice =
  | "day"
  | "week"
  | "month"
  | "quarter"
  | "year"
  | "all"
  | "custom";

export const choices: { value: Choice; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "quarter", label: "Quarter" },
  { value: "year", label: "Year" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom" },
];

const DAY = 86_400_000;

const format = (time: number, options: Intl.DateTimeFormatOptions) =>
  new Date(time).toLocaleDateString(undefined, options);

const sameYear = (a: number, b: number) =>
  new Date(a).getFullYear() === new Date(b).getFullYear();

const dayRange = ({ from, to }: Period) => {
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    ...(!(sameYear(from, to - 1) && sameYear(from, Date.now())) && {
      year: "numeric",
    }),
  };
  const formatter = new Intl.DateTimeFormat(undefined, options);
  // says what both have in common only once, as in "Dec 21 – 27"; not in Safari 14.0
  return formatter.formatRange
    ? formatter.formatRange(from, to - 1)
    : `${format(from, options)} – ${format(to - 1, options)}`;
};

/** The name of a period, for example "December 2026". */
export function describePeriod(period: Period, unit: Unit | "range"): string {
  const { from } = period;
  switch (unit) {
    case "day":
      return format(from, {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...(!sameYear(from, Date.now()) && { year: "numeric" }),
      });
    case "week":
      return `Week ${weekOf(dayOf(from)).week}, ${dayRange(period)}`;
    case "month":
      return format(from, { month: "long", year: "numeric" });
    case "quarter": {
      const d = new Date(from);
      return `Quarter ${d.getMonth() / 3 + 1}, ${d.getFullYear()}`;
    }
    case "year":
      return String(new Date(from).getFullYear());
    case "range":
      return dayRange(period);
  }
}

/** Short label below a bar. */
export function describeBar({ from }: Period, unit: Unit): string {
  switch (unit) {
    case "day":
      return format(from, { weekday: "short" });
    case "week":
      return format(from, { day: "numeric", month: "numeric" });
    case "month":
      return format(from, { month: "short" });
    default:
      return String(new Date(from).getFullYear());
  }
}

/** Which bars show a period best. */
export function barUnit(choice: Choice, { from, to }: Period): Unit {
  if (choice === "day" || choice === "week" || choice === "month") return "day";
  if (choice === "quarter") return "week";
  if (choice === "year") return "month";
  const days = (to - from) / DAY;
  if (days <= 45) return "day";
  if (days <= 200) return "week";
  return days <= 3 * 366 ? "month" : "year";
}

const unitNames: Partial<Record<Unit, string>> = {
  day: "Days",
  week: "Weeks",
  month: "Months",
  quarter: "Quarters",
  year: "Years",
};
/** What the bars are, as a heading. */
export const nameOfBars = (unit: Unit) => unitNames[unit] ?? "Over time";

/** Which bar is the longest one, for example "most on Wednesday". */
export function describeMost(
  bars: Period[],
  times: number[],
  unit: Unit,
): string {
  const most = bars[times.indexOf(Math.max(...times))];
  if (!most) return "";
  if (unit === "day")
    return `most on ${format(
      most.from,
      bars.length <= 7
        ? { weekday: "long" }
        : { weekday: "short", day: "numeric", month: "short" },
    )}`;
  if (unit === "week") return `most in week ${weekOf(dayOf(most.from)).week}`;
  return `most in ${describePeriod(most, unit)}`;
}

/** Between which hours most work happened, for example "9:00 to 17:00": the
 * shortest time with four fifths of it, so that a late evening does not count. */
export function describeHours(hours: number[]): string {
  const total = hours.reduce((sum, ms) => sum + ms, 0);
  if (!total) return "";
  for (let length = 1; ; length++)
    for (let first = 0; first + length <= hours.length; first++) {
      const inside = hours.slice(first, first + length);
      if (inside.reduce((sum, ms) => sum + ms, 0) >= total * 0.8)
        return `${first}:00 to ${first + length}:00`;
    }
}

/** The whole time from the first entry to today. */
export const everything = (first: number, now: number): Period => ({
  from: periodOf("day", Math.min(first, now)).from,
  to: periodOf("day", now).to,
});
