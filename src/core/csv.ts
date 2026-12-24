// Plain CSV, for programs that cannot read the spreadsheet.
import { countedRows, type Row } from "./rows";
import { dayOf, pad } from "./time";

const dateTime = (time: number) => {
  const d = new Date(time);
  return `${dayOf(time)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** "1:30:00". Every spreadsheet reads this, unlike 1.5, which some take for a date. */
const duration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
};

/** Text that a spreadsheet would run as a formula gets an apostrophe in front. */
const text = (s: string) => {
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** The same rows as in the spreadsheet, see `countedRows`. */
export const writeCsv = (entries: Row[], project = ""): string =>
  // the mark at the start tells Excel that this is UTF-8
  "\uFEFF" +
  [
    ["Task", "Start", "End", "Time", "Break", "Note"],
    ...countedRows(entries, project).map((r) => [
      r.label,
      dateTime(r.start),
      dateTime(r.end),
      duration(r.end - r.start),
      r.isBreak ? "yes" : "",
      r.note,
    ]),
  ]
    .map((cells) => cells.map(text).join(",") + "\r\n")
    .join("");
