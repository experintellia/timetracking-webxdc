import { Modal } from "./Modal";
import { DateTime } from "luxon";
import { useRef, useState } from "react";
import { endEntry, markEntryAsDeleted, type TaskEntry } from "../store";
import { useNow } from "../useNow";
import {
  dateTimeToInputDateString,
  formatDuration,
  inputDateStringToDateTime,
  quickDurations,
} from "../util";

const showTime = (time: number) =>
  DateTime.fromMillis(time).toLocaleString(DateTime.TIME_SIMPLE);

/** Ends the running timer at an earlier time. */
export function ForgotToStopDialog({
  entry,
  onClose,
}: {
  entry: TaskEntry;
  onClose: () => void;
}) {
  const now = useNow();
  // Without this, the time field can be the first thing to get the focus, and
  // iPhones then open their date picker on top of the dialog.
  const title = useRef<HTMLHeadingElement>(null);
  const [typed, setTyped] = useState(
    dateTimeToInputDateString(DateTime.fromMillis(now)),
  );

  // The input knows no seconds, so the minute of the start and the current
  // minute need care: the end has to be after the start and not in the future.
  const minute = inputDateStringToDateTime(typed).toMillis();
  const startMinute = DateTime.fromMillis(entry.start).startOf("minute");
  const valid = minute >= startMinute.toMillis() && minute <= now;
  const end = Math.min(now, Math.max(minute, entry.start + 1000));

  const quick = quickDurations(now - entry.start);

  const stopAt = (time: number, isBreak = false) => {
    endEntry(entry.id, time, isBreak);
    onClose();
  };

  return (
    <Modal title="When did you stop?" titleRef={title} onClose={onClose}>
      <p className="break-words text-sm">
        {entry.label}, started{" "}
        {DateTime.fromMillis(entry.start).toLocaleString(DateTime.DATETIME_MED)}
      </p>
      <div className="flex gap-2 empty:hidden">
        {quick.map((ms) => (
          <button
            key={ms}
            className="btn h-auto grow flex-col flex-nowrap gap-0 py-2"
            onClick={() => stopAt(entry.start + ms)}
          >
            <span>{showTime(entry.start + ms)}</span>
            <span className="text-xs font-normal normal-case">
              {formatDuration(ms)}
            </span>
          </button>
        ))}
      </div>
      <form
        className="space-y-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          if (valid) stopAt(end);
        }}
      >
        <label className="block text-sm">
          {quick.length > 0 ? "Or set the end time" : "Set the end time"}
          <input
            type="datetime-local"
            className="input input-bordered mt-1 w-full"
            value={typed}
            min={dateTimeToInputDateString(startMinute)}
            max={dateTimeToInputDateString(DateTime.fromMillis(now))}
            required
            onChange={(ev) => setTyped(ev.target.value)}
          />
        </label>
        <button className="btn btn-primary w-full" disabled={!valid}>
          {valid
            ? `Save ${formatDuration(end - entry.start)}`
            : "Not between the start and now"}
        </button>
      </form>
      <div className="flex gap-2">
        <button className="btn flex-1" onClick={() => stopAt(Date.now(), true)}>
          It was a break
        </button>
        <button
          className="btn-danger btn flex-1"
          onClick={() => {
            markEntryAsDeleted(entry.id);
            onClose();
          }}
        >
          Delete entry
        </button>
      </div>
      <button className="btn btn-ghost w-full" onClick={onClose}>
        Keep it running
      </button>
    </Modal>
  );
}
