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

const dayRange = ({ from, to }: Period) =>
  `${format(from, { day: "numeric", month: "short", ...(!sameYear(from, to - 1) && { year: "numeric" }) })} – ${format(
    to - 1,
    {
      day: "numeric",
      month: "short",
      year: "numeric",
    },
  )}`;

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

/** The whole time from the first entry to today. */
export const everything = (first: number, now: number): Period => ({
  from: periodOf("day", Math.min(first, now)).from,
  to: periodOf("day", now).to,
});
