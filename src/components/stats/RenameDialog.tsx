import { Modal } from "../Modal";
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
    <Modal title="Rename in all entries" onClose={() => onClose()}>
      <form
        className="space-y-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (!to || to === project) return;
          renameProject(project, to);
          onClose(to);
        }}
      >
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
        <div className="flex gap-2">
          <button
            type="button"
            className="btn flex-1"
            onClick={() => onClose()}
          >
            Cancel
          </button>
          <button
            className="btn btn-primary flex-1"
            disabled={!to || to === project}
          >
            {there > 0 ? "Merge" : "Rename"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
