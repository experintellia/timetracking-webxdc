import { Dialog } from "@headlessui/react";
import { useMemo, useState } from "react";
import { cleanLabel, isIn } from "../../core";
import { renameProject, useStore } from "../../store";
import { LabelSuggestions } from "../LabelSuggestions";

const count = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;

/** Gives a project or task another name in all entries, or merges it into another one. */
export function RenameDialog({
  project,
  onClose,
}: {
  project: string;
  /** with the new name, or without one when nothing changed */
  onClose: (to?: string) => void;
}) {
  const entries = useStore((s) => s.entries);
  const [typed, setTyped] = useState(project);
  const to = cleanLabel(typed);

  const { affected, there } = useMemo(() => {
    const used = entries.filter((e) => !e.deleted);
    const affected = used.filter((e) => isIn(e.label, project));
    return {
      affected: affected.length,
      // what is already called like that and does not get renamed itself
      there: used.filter(
        (e) => to && isIn(e.label, to) && !isIn(e.label, project),
      ).length,
    };
  }, [entries, project, to]);

  return (
    <Dialog open={true} onClose={() => onClose()} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 overflow-y-auto">
        <div className="flex min-h-full items-center justify-center p-4">
          <Dialog.Panel className="w-full max-w-sm rounded bg-white p-4 dark:bg-stone-800">
            <form
              className="space-y-3"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!to || to === project) return;
                renameProject(project, to);
                onClose(to);
              }}
            >
              <Dialog.Title as="h3" className="text-lg font-bold">
                Rename in all entries
              </Dialog.Title>
              <input
                type="text"
                aria-label="new name"
                className="input input-bordered w-full"
                value={typed}
                onChange={(ev) => setTyped(ev.target.value)}
              />
              {typed !== project && (
                <LabelSuggestions typed={typed} onPick={setTyped} max={5} />
              )}
              <p className="text-sm">
                {count(affected)} in all periods will change.
                {there > 0 &&
                  ` There are already ${count(there)} in “${to}”. You cannot separate the two again later in one step.`}
              </p>
              <div className="flex justify-between">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onClose()}
                >
                  Cancel
                </button>
                <button className="btn btn-sm" disabled={!to || to === project}>
                  {there > 0 ? "Merge" : "Rename"}
                </button>
              </div>
            </form>
          </Dialog.Panel>
        </div>
      </div>
    </Dialog>
  );
}
