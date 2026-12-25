import { Modal } from "./Modal";
import { DateTime } from "luxon";
import type { Issue } from "../core";
import { describeFix, describeIssue } from "../issues";
import { applyFix, getFixes, type TaskEntry } from "../store";

/** "Thu, Dec 24, 9:30 AM – 11:00 AM", with the day of the end if it is another one */
function showTimes({ start, end }: TaskEntry) {
  const from = DateTime.fromMillis(start);
  const to = end === undefined ? undefined : DateTime.fromMillis(end);
  const long = DateTime.DATETIME_MED_WITH_WEEKDAY;
  return `${from.toLocaleString(long)} – ${
    to?.toLocaleString(from.hasSame(to, "day") ? DateTime.TIME_SIMPLE : long) ??
    "open"
  }`;
}

/** Everything that is wrong with one entry, with ways to solve it. */
export function FixDialog({
  entry,
  issues,
  labelOf,
  onEdit,
  onClose,
}: {
  entry: TaskEntry;
  issues: Issue[];
  labelOf: (id: string) => string | undefined;
  onEdit: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={entry.label} onClose={onClose}>
      <p className="text-sm">{showTimes(entry)}</p>
      {issues.map((issue, i) => (
        <div key={i} className="space-y-2">
          <p>{describeIssue(issue, entry.id, labelOf)}</p>
          {getFixes(issue).map((fix) => (
            <button
              key={fix.kind + fix.entry.id}
              className="btn h-auto min-h-12 w-full justify-start py-2 text-start leading-snug"
              onClick={() => {
                applyFix(fix);
                if (issues.length === 1) onClose();
              }}
            >
              {describeFix(fix)}
            </button>
          ))}
        </div>
      ))}
      <div className="flex gap-2 border-t border-[--chart-line] pt-4">
        <button className="btn btn-ghost flex-1" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-ghost flex-1" onClick={onEdit}>
          Edit entry
        </button>
      </div>
    </Modal>
  );
}
