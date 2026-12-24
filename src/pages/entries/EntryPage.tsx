import { DateTime, Duration } from "luxon";
import { useEffect, useState } from "react";
import { SubmitHandler, useForm } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { AlertDialog } from "../../components/AlertDialog";
import { LabelSuggestions } from "../../components/LabelSuggestions";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import {
  editEntry,
  getEntryHistory,
  markEntryAsDeleted,
  restoreEntry,
  TaskEntry,
  useStore,
} from "../../store";
import {
  dateTimeToInputDateString,
  inputDateStringToDateTime,
} from "../../util";

export function EntryPage() {
  let { id } = useParams();
  const navigate = useNavigate();

  const entry = useStore((store) => store.entries.find((e) => e.id === id));
  const [formKey, setFormKey] = useState(0);
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);

  useEffect(() => {
    // go back if not found
    if (!entry) navigate(-1);
  }, [!entry]);

  if (!entry) {
    return null;
  }

  return (
    <div className="absolute top-0 flex h-full w-full flex-col">
      <div className="flex items-center py-1">
        <button
          className="p-2 text-start shrink-0"
          onClick={() => navigate(-1)}
        >
          &lt; Back
        </button>
        <h1
          className={`grow pl-3 text-xl font-bold ${
            entry.deleted ? "text-red-700 line-through" : ""
          } whitespace-nowrap text-ellipsis overflow-hidden`}
        >
          {entry.label}
        </h1>
        <button
          className="px-2 text-red-600 hover:text-red-800"
          onClick={() =>
            entry.deleted
              ? restoreEntry(entry.id)
              : setShowDeleteConfirmation(true)
          }
        >
          {entry.deleted ? "Restore" : "Delete"}
        </button>
      </div>
      <hr />

      <div className="relative m-2 flex flex-grow flex-col overflow-y-scroll">
        <EntryEditForm
          entry={entry}
          key={formKey}
          onSubmit={() => {
            // make the form reset with new values so it it no longer dirty.
            setFormKey((old) => old + 1);
          }}
        />
        <div className="divider">History</div>
        <div className="overflow-y-scroll">
          <ul>
            {getEntryHistory(entry.id).map(({ time, what }, i) => (
              <li key={i}>
                {DateTime.fromMillis(time).toLocaleString(
                  DateTime.DATETIME_SHORT,
                )}{" "}
                {what}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {showDeleteConfirmation && (
        <ConfirmDialog
          onAnswer={(confirmed) => {
            if (confirmed) {
              markEntryAsDeleted(entry.id);
            }
            setShowDeleteConfirmation(false);
          }}
          title={"Delete Entry?"}
          message={`Are you sure you want to delete this entry? You can restore it from the list of deleted entries.`}
        />
      )}
    </div>
  );
}

function EntryEditForm({
  entry,
  onSubmit: onSubmitDone,
}: {
  entry: TaskEntry;
  onSubmit: () => void;
}) {
  type FormValues = {
    label: string;
    isBreak: boolean;
    start: string;
    end: string | undefined;
  };

  const {
    watch,
    register,
    handleSubmit,
    formState: { isDirty, dirtyFields, errors },
    setValue,
  } = useForm<FormValues>({
    defaultValues: {
      label: entry.label,
      // convert undefined to false so the isDirty check works when users revert their changes
      isBreak: !!entry.is_break,
      start: dateTimeToInputDateString(DateTime.fromMillis(entry.start)),
      end: entry.end
        ? dateTimeToInputDateString(DateTime.fromMillis(entry.end))
        : undefined,
    },
  });

  const [duration, setDuration] = useState<Duration | null>(null);

  useEffect(() => {
    entry.duration && setDuration(Duration.fromDurationLike(entry.duration));
    const { unsubscribe } = watch((values) => {
      const start =
        (values.start && inputDateStringToDateTime(values.start).toMillis()) ||
        entry.start;
      const end =
        (values.end && inputDateStringToDateTime(values.end).toMillis()) ||
        entry.end;
      if (!end) {
        setDuration(null);
      } else {
        setDuration(Duration.fromDurationLike(end - start));
      }
    });
    return unsubscribe;
  }, [entry.duration, entry.start, entry.end]);

  const [submitError, setSubmitError] = useState<string | null>(null);

  const onSubmit: SubmitHandler<FormValues> = (newValues) => {
    try {
      if (!entry) {
        throw new Error("entry is undefined, this should not happen");
      }
      const updated_properties: Parameters<typeof editEntry>[1] = {};
      // only what the user changed here: another device may have changed the rest
      // while the form was open
      if (dirtyFields.label && entry.label !== newValues.label) {
        updated_properties.label = newValues.label;
      }
      if (dirtyFields.isBreak && !!entry.is_break !== newValues.isBreak) {
        updated_properties.isBreak = newValues.isBreak;
      }
      if (dirtyFields.start && newValues.start) {
        if (
          dateTimeToInputDateString(DateTime.fromMillis(entry.start)) !=
          newValues.start
        ) {
          const converted_start: DateTime = inputDateStringToDateTime(
            newValues.start,
          );
          updated_properties.start = converted_start.toMillis();
        }
      }
      if (dirtyFields.end && newValues.end) {
        if (
          dateTimeToInputDateString(DateTime.fromMillis(entry.end || 0)) !=
          newValues.end
        ) {
          const converted_end: DateTime = inputDateStringToDateTime(
            newValues.end,
          );
          updated_properties.end = converted_end.toMillis();
        }
      }

      const { start = entry.start, end = entry.end } = updated_properties;
      const timesChanged = start !== entry.start || end !== entry.end;
      if (timesChanged && end !== undefined && end - start < 1000) {
        throw new Error("The end must be after the start.");
      }
      if (Object.keys(updated_properties).length !== 0) {
        editEntry(entry.id, updated_properties);
        onSubmitDone();

        // selectEntry.bind(null, null) // go back to overview
      }
    } catch (error: any) {
      setSubmitError(error.message);
    }
  };

  // null while there is nothing to suggest
  const [typedLabel, setTypedLabel] = useState<string | null>(null);
  const registerLabel = register("label", {
    validate: (label) => !!label.trim() || "A task needs a name.",
    onChange: (ev) => setTypedLabel(ev.target.value),
  });

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full">
      <div className="flex items-center">
        <div
          className={`edit-entry-dirty ${
            dirtyFields.label ? "visible" : "invisible"
          }`}
        />
        <label className={`pr-2`} htmlFor={registerLabel.name}>
          Label
        </label>
        <input
          type="text"
          {...registerLabel}
          className="input input-bordered grow"
          minLength={2}
        />
      </div>
      <p className="text-red-600">{errors.label?.message}</p>
      {typedLabel !== null && (
        <LabelSuggestions
          typed={typedLabel}
          onPick={(label) => {
            setValue("label", label, { shouldDirty: true });
            setTypedLabel(label.endsWith(": ") ? label : null);
          }}
        />
      )}
      <br />
      <label className={`flex items-center`}>
        <div
          className={`edit-entry-dirty ${
            dirtyFields.start ? "visible" : "invisible"
          }`}
        />
        <div className="pr-2">Start</div>
        <input
          type="datetime-local"
          {...register("start")}
          className="input input-bordered max-w-xs"
        />
      </label>
      <p className="text-red-600">{errors.start?.message}</p>
      <br />
      <label className={`flex items-center`}>
        <div
          className={`edit-entry-dirty ${
            dirtyFields.end ? "visible" : "invisible"
          }`}
        />
        <div className="pr-2">End</div>
        <input
          type="datetime-local"
          {...register("end")}
          className="input input-bordered max-w-xs"
        />
      </label>
      <p className="text-red-600">{errors.end?.message}</p>
      <br />
      {duration && (
        <div className={`flex items-center`}>
          <div
            className={`edit-entry-dirty ${
              dirtyFields.start || dirtyFields.end ? "visible" : "invisible"
            }`}
          />
          Duration:{" "}
          {duration.shiftTo("hours", "minutes", "seconds").toHuman({
            maximumFractionDigits: 0,
            listStyle: "narrow",
            unitDisplay: "short",
          })}
        </div>
      )}
      <br />
      <label className={`flex items-center`}>
        <div
          className={`edit-entry-dirty ${
            dirtyFields.isBreak ? "visible" : "invisible"
          }`}
        />
        <div className="grow pr-2">Break (not counted)</div>
        <input type="checkbox" {...register("isBreak")} />
      </label>
      <p className="text-red-600">{errors.isBreak?.message}</p>
      <p className="text-red-600">{errors.root?.message}</p>
      <button className="btn" disabled={!isDirty} role="submit">
        Save Changes
      </button>
      {submitError && (
        <AlertDialog
          onClose={() => setSubmitError(null)}
          title={"Error editing entry"}
          message={submitError}
        />
      )}
    </form>
  );
}
