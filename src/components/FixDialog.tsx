import { Dialog } from "@headlessui/react";
import type { Issue } from "../core";
import { describeFix, describeIssue } from "../issues";
import { applyFix, getFixes, type TaskEntry } from "../store";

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
    <Dialog open={true} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Dialog.Panel className="w-full max-w-sm space-y-3 rounded bg-white p-4 dark:bg-stone-800">
            <Dialog.Title as="h3" className="text-lg font-bold">
              {entry.label}
            </Dialog.Title>
            <p className="text-sm">
              {new Date(entry.start).toLocaleString()} –{" "}
              {entry.end ? new Date(entry.end).toLocaleString() : "open"}
            </p>
            {issues.map((issue, i) => (
              <div key={i} className="space-y-2">
                <p>{describeIssue(issue, entry.id, labelOf)}</p>
                {getFixes(issue).map((fix) => (
                  <button
                    key={fix.kind + fix.entry.id}
                    className="entries-page-entry-btn w-full p-2 text-start"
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
            <div className="flex justify-between">
              <button className="btn btn-sm" onClick={onClose}>
                Cancel
              </button>
              <button className="btn btn-sm" onClick={onEdit}>
                Edit entry
              </button>
            </div>
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
