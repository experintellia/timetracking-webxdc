import { useState } from "react";
import { goalFor, goalProgress, periodOf, type Period } from "../../core";
import { setGoal } from "../../store";
import { formatDuration } from "../../util";
import { describePeriod } from "./period";

const HOUR = 3_600_000;

/** Monthly goal in hours, for everything or for one project. */
export function Goal({
  project,
  goal,
  done,
  month,
  canEdit,
}: {
  project: string;
  goal: number;
  done: number;
  month: Period;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const now = Date.now();
  const { left, expected } = goalProgress(goal * HOUR, done, month, now);
  const isNow = month.from <= now && now < month.to;
  const ahead = done - expected;

  if (editing)
    return (
      <form
        className="flex items-center gap-2"
        onSubmit={(ev) => {
          ev.preventDefault();
          const hours = Number(new FormData(ev.currentTarget).get("hours"));
          setGoal(project, hours);
          setEditing(false);
        }}
      >
        <label className="flex grow items-center gap-2">
          Hours per month
          <input
            name="hours"
            type="number"
            min={0}
            max={744}
            step="any"
            autoFocus
            defaultValue={goal || ""}
            className="input input-bordered input-sm w-20"
          />
        </label>
        <button className="btn btn-primary btn-sm">Save</button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => setEditing(false)}
        >
          Cancel
        </button>
      </form>
    );

  if (!goal)
    return canEdit ? (
      <button
        className="text-start text-sm underline"
        onClick={() => setEditing(true)}
      >
        Set a monthly goal
      </button>
    ) : (
      <p className="text-sm">No monthly goal</p>
    );

  return (
    <div className="chart">
      <div className="flex text-sm">
        <span className="grow">
          Goal: {goal} h,{" "}
          {left > 0
            ? `${formatDuration(left)} left`
            : `${formatDuration(-left)} over`}
          {isNow &&
            left > 0 &&
            (Math.abs(ahead) < 60_000
              ? ", on track"
              : `, ${formatDuration(Math.abs(ahead))} ${
                  ahead > 0 ? "ahead" : "behind"
                }`)}
        </span>
        {canEdit && (
          <button className="underline" onClick={() => setEditing(true)}>
            Change
          </button>
        )}
      </div>
      <div className="relative mt-1 h-2 rounded bg-[--chart-track]">
        <div
          className="h-full rounded bg-[--chart-1]"
          style={{ width: `${Math.min(1, done / (goal * HOUR)) * 100}%` }}
        />
        {isNow && (
          <div
            className="absolute -inset-y-1 w-0.5 bg-current"
            title="Where you would be with equal weekdays"
            style={{ left: `${(expected / (goal * HOUR)) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}

/** Over or undertime in a longer period, compared with the monthly goal. */
export function Balance({
  goal,
  done,
  period,
  first,
}: {
  goal: number;
  done: number;
  period: Period;
  /** when the first work was; nothing is expected before that */
  first?: number;
}) {
  const now = Date.now();
  if (!goal || first === undefined) return null;
  const counted = {
    from: Math.max(period.from, periodOf("day", first).from),
    to: Math.min(period.to, periodOf("day", now).to),
  };
  if (counted.from >= counted.to) return null;
  const over = done - goalFor(goal * HOUR, counted);
  return (
    <div className="text-sm">
      <p>
        {Math.abs(over) < 60_000
          ? "Exactly your goal"
          : `${formatDuration(Math.abs(over))} ${over > 0 ? "over" : "under"} your goal`}{" "}
        of {goal} h per month
      </p>
      <p className="text-[--chart-muted]">
        {describePeriod(counted, "range")}, Monday to Friday, holidays too
      </p>
    </div>
  );
}
