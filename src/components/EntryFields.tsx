import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { useState } from "react";
import { cleanLabel } from "../core";
import type { TaskEntry } from "../store";
import { formatDuration, inputDateStringToDateTime } from "../util";
import { LabelSuggestions } from "./LabelSuggestions";

/** What can be entered about an entry. Times are values of `datetime-local`. */
export type EntryValues = {
  label: string;
  isBreak: boolean;
  start: string;
  end: string;
};

export const timeOf = (value: string | undefined) =>
  value ? inputDateStringToDateTime(value).toMillis() : undefined;

function Field({
  name,
  changed,
  children,
}: {
  name: string;
  changed?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="flex justify-between pb-1 text-sm font-semibold">
        {name}
        {changed && (
          <span className="font-normal text-amber-800 dark:text-amber-400">
            changed
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

/** The fields for an entry, for a new one and for changing one. */
export function EntryFields({
  form,
  entry,
}: {
  form: UseFormReturn<EntryValues>;
  /** what is changed, if it is not a new one */
  entry?: TaskEntry;
}) {
  const {
    register,
    setValue,
    watch,
    formState: { dirtyFields, errors },
  } = form;
  // null while there is nothing to suggest
  const [typedLabel, setTypedLabel] = useState<string | null>(null);

  // a running one does not need an end
  const isRunning = entry !== undefined && entry.end === undefined;
  const typed = watch(["start", "end"]).map(timeOf);
  // the fields have no seconds
  const start = entry && !dirtyFields.start ? entry.start : typed[0];
  const end = entry && !dirtyFields.end ? entry.end : typed[1];
  const duration =
    start === undefined || end === undefined ? undefined : end - start;

  return (
    <>
      <div className="space-y-2">
        <Field name="Task" changed={dirtyFields.label}>
          <input
            type="text"
            {...register("label", {
              validate: (label) =>
                !!cleanLabel(label) || "A task needs a name.",
              onChange: (ev) => setTypedLabel(ev.target.value),
            })}
            placeholder="project: task"
            className="input input-bordered w-full"
          />
        </Field>
        {errors.label?.message && (
          <p className="text-red-700 dark:text-red-400">
            {errors.label.message}
          </p>
        )}
        {typedLabel !== null && (
          <LabelSuggestions
            typed={typedLabel}
            onPick={(label) => {
              setValue("label", label, {
                shouldDirty: true,
                shouldValidate: true,
              });
              setTypedLabel(label.endsWith(": ") ? label : null);
            }}
          />
        )}
      </div>
      <Field name="Start" changed={dirtyFields.start}>
        <input
          type="datetime-local"
          {...register("start", { required: true })}
          className="input input-bordered w-full"
        />
      </Field>
      <Field name="End" changed={dirtyFields.end}>
        <input
          type="datetime-local"
          {...register("end", { required: !isRunning })}
          className="input input-bordered w-full"
        />
      </Field>
      <p className="text-sm text-[--chart-muted]" role="status">
        {duration === undefined
          ? isRunning
            ? "Still running"
            : "Choose a start and an end"
          : duration < 0
            ? "The end is before the start"
            : `Takes ${formatDuration(duration)}`}
      </p>
      <label className="flex min-h-11 items-center gap-3">
        <span className="grow font-semibold">
          Break{" "}
          <span className="text-sm font-normal text-[--chart-muted]">
            (not counted)
          </span>
        </span>
        <input type="checkbox" className="toggle" {...register("isBreak")} />
      </label>
    </>
  );
}
