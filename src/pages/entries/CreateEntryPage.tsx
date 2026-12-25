import { DateTime } from "luxon";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";

import { AlertDialog } from "../../components/AlertDialog";
import {
  EntryFields,
  timeOf,
  type EntryValues,
} from "../../components/EntryFields";
import { Page } from "../../components/Page";
import { createEntry, useStore } from "../../store";
import { dateTimeToInputDateString } from "../../util";

const HOUR = 3_600_000;

const toInput = (time: number) =>
  dateTimeToInputDateString(DateTime.fromMillis(time));

/** The time since the last entry of today, or else the last hour. */
function suggestTimes(): Pick<EntryValues, "start" | "end"> {
  const now = Date.now();
  const midnight = DateTime.fromMillis(now).startOf("day").toMillis();
  const lastEnd = Math.max(
    ...useStore
      .getState()
      .entries.filter((e) => !e.deleted && e.end !== undefined && e.end <= now)
      .map((e) => e.end!),
    0,
  );
  const start = lastEnd >= midnight ? lastEnd : now - HOUR;
  return { start: toInput(start), end: toInput(now) };
}

export function CreateEntryPage() {
  const navigate = useNavigate();
  const [another, setAnother] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [defaultValues] = useState(() => ({
    label: "",
    isBreak: false,
    ...suggestTimes(),
  }));
  const form = useForm<EntryValues>({ defaultValues });

  const save = form.handleSubmit((values) => {
    try {
      const start = timeOf(values.start)!;
      const end = timeOf(values.end)!;
      if (end - start < 1000)
        throw new Error("The end must be after the start.");
      createEntry(values.label, start, end, values.isBreak);
      if (another)
        // the next one most likely begins where this one ended
        form.reset({
          label: "",
          isBreak: false,
          start: values.end,
          end: values.end,
        });
      else navigate(-1);
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    }
  });

  return (
    <Page title="New entry">
      <form onSubmit={save} className="space-y-4">
        <EntryFields form={form} />
        <label className="flex min-h-11 items-center gap-3">
          <span className="grow font-semibold">Add another one after it</span>
          <input
            type="checkbox"
            className="toggle"
            checked={another}
            onChange={() => setAnother(!another)}
          />
        </label>
        <button className="btn btn-primary w-full">Add entry</button>
      </form>
      {error && <AlertDialog message={error} onClose={() => setError(null)} />}
    </Page>
  );
}
