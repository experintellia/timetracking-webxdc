import { DateTime } from "luxon";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { AlertDialog } from "../../components/AlertDialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import {
  EntryFields,
  timeOf,
  type EntryValues,
} from "../../components/EntryFields";
import { Page } from "../../components/Page";
import {
  editEntry,
  getEntryHistory,
  markEntryAsDeleted,
  restoreEntry,
  TaskEntry,
  useStore,
} from "../../store";
import { dateTimeToInputDateString } from "../../util";

export function EntryPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const entry = useStore((store) => store.entries.find((e) => e.id === id));
  const [formKey, setFormKey] = useState(0);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);

  useEffect(() => {
    // go back if not found
    if (!entry) navigate(-1);
  }, [!entry]);

  if (!entry) return null;

  return (
    <Page
      title={entry.deleted ? "Deleted entry" : "Edit entry"}
      action={
        <button
          className={`min-h-11 px-2 ${entry.deleted ? "text-[--active]" : "text-red-700 dark:text-red-400"}`}
          onClick={() =>
            entry.deleted
              ? restoreEntry(entry.id)
              : setShowDeleteConfirmation(true)
          }
        >
          {entry.deleted ? "Restore" : "Delete"}
        </button>
      }
    >
      <EntryEditForm
        entry={entry}
        key={formKey}
        // make the form reset with new values so it is no longer dirty.
        onSaved={() => setFormKey((old) => old + 1)}
      />
      <h2 className="pb-1 pt-8 font-semibold">History</h2>
      <ul className="space-y-1 break-words text-sm">
        {getEntryHistory(entry.id).map(({ time, what }, i) => (
          <li key={i}>
            <span className="text-[--chart-muted]">
              {DateTime.fromMillis(time).toLocaleString(
                DateTime.DATETIME_SHORT,
              )}
            </span>{" "}
            {what}
          </li>
        ))}
      </ul>
      {showDeleteConfirmation && (
        <ConfirmDialog
          title="Delete this entry?"
          message="You can restore it later: choose “Show deleted” in the menu of Entries."
          confirm="Delete entry"
          onAnswer={(confirmed) => {
            if (confirmed) markEntryAsDeleted(entry.id);
            setShowDeleteConfirmation(false);
          }}
        />
      )}
    </Page>
  );
}

const toInput = (time: number | undefined) =>
  time === undefined
    ? ""
    : dateTimeToInputDateString(DateTime.fromMillis(time));

function EntryEditForm({
  entry,
  onSaved,
}: {
  entry: TaskEntry;
  onSaved: () => void;
}) {
  const form = useForm<EntryValues>({
    defaultValues: {
      label: entry.label,
      isBreak: !!entry.is_break,
      start: toInput(entry.start),
      end: toInput(entry.end),
    },
  });
  const { isDirty, dirtyFields } = form.formState;
  const [error, setError] = useState<string | null>(null);

  const save = form.handleSubmit((values) => {
    try {
      const changes: Parameters<typeof editEntry>[1] = {};
      // only what the user changed here: another device may have changed the rest
      // while the form was open
      if (dirtyFields.label && entry.label !== values.label)
        changes.label = values.label;
      if (dirtyFields.isBreak && !!entry.is_break !== values.isBreak)
        changes.isBreak = values.isBreak;
      // the fields know no seconds, so the same minute is not a change
      if (dirtyFields.start && toInput(entry.start) !== values.start)
        changes.start = timeOf(values.start);
      if (dirtyFields.end && values.end && toInput(entry.end) !== values.end)
        changes.end = timeOf(values.end);

      const { start = entry.start, end = entry.end } = changes;
      const timesChanged = start !== entry.start || end !== entry.end;
      if (timesChanged && end !== undefined && end - start < 1000)
        throw new Error("The end must be after the start.");
      if (Object.keys(changes).length === 0) return;
      editEntry(entry.id, changes);
      onSaved();
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  });

  return (
    <form onSubmit={save} className="space-y-4">
      <EntryFields form={form} entry={entry} />
      <button className="btn btn-primary w-full" disabled={!isDirty}>
        Save changes
      </button>
      {error && <AlertDialog message={error} onClose={() => setError(null)} />}
    </form>
  );
}
