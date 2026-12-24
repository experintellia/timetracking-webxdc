// The rows of an export.
import { isIn } from "./stats";
import { countOnce, dayOf, pad } from "./time";

export type Row = {
  id: string;
  label: string;
  start: number;
  end: number;
  isBreak: boolean;
};

export const clock = (time: number) => {
  const d = new Date(time);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** Minutes that the clocks were changed by between two times, negative in spring. */
const clockChange = (start: number, end: number) =>
  new Date(end).getTimezoneOffset() - new Date(start).getTimezoneOffset();

/**
 * What an export lists: the time that counts, by start. An entry with another
 * one inside it gets two rows, and a note gives the times that were entered.
 *
 * Pass all entries of the time range, also for a single project, because
 * others can overlap with it.
 */
export function countedRows(entries: Row[], project = "") {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const pieces = countOnce(entries);
  const counted = new Set(pieces.map((p) => p.id));
  return [
    ...pieces,
    // completely covered by others: still listed, with no time
    ...entries
      .filter((e) => !counted.has(e.id))
      .map((e) => ({ id: e.id, start: e.start, end: e.start })),
  ]
    .filter(
      ({ id }) =>
        project === "" ||
        (isIn(byId.get(id)!.label, project) && !byId.get(id)!.isBreak),
    )
    .sort((a, b) => a.start - b.start)
    .map((p) => {
      const e = byId.get(p.id)!;
      const changed = p.start !== e.start || p.end !== e.end;
      const day = dayOf(e.end) === dayOf(e.start) ? "" : dayOf(e.end) + " ";
      return {
        ...p,
        label: e.label,
        isBreak: e.isBreak,
        // a spreadsheet only knows the time on the clock
        shift: clockChange(p.start, p.end),
        note: [
          changed &&
            `Overlap! Entered as ${clock(e.start)} to ${day}${clock(e.end)}`,
          clockChange(p.start, p.end) && "The clocks changed",
        ]
          .filter(Boolean)
          .join(". "),
      };
    });
}
