import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChartPieIcon,
} from "@heroicons/react/24/outline";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ActivityMap } from "../components/stats/ActivityMap";
import { Bars } from "../components/stats/Bars";
import { Goal } from "../components/stats/Goal";
import { ProjectList } from "../components/stats/ProjectList";
import {
  barUnit,
  choices,
  describePeriod,
  everything,
  type Choice,
} from "../components/stats/period";
import {
  clockTime,
  dayOf,
  inPeriod,
  isIn,
  levels,
  parts,
  perDay,
  periodOf,
  split,
  summary,
  timeIn,
  type Period,
} from "../core";
import { useStore } from "../store";
import { formatDuration } from "../util";

/** What is shown is kept in the address, so that the back button works. */
function useChoice() {
  const [params, setParams] = useSearchParams();
  const now = Date.now();
  const work = useStore((s) => s.work);

  const wanted = params.get("show");
  const choice = choices.find((c) => c.value === wanted)?.value ?? "week";
  const project = params.get("project") ?? "";
  const at = Number(params.get("at")) || now;

  const dayParam = (name: string, otherwise: number) =>
    /^\d{4}-\d\d-\d\d$/.test(params.get(name) ?? "")
      ? clockTime(params.get(name)!, 0, 0)
      : otherwise;
  let period: Period;
  if (choice === "all") period = everything(work[0]?.start ?? now, now);
  else if (choice === "custom") {
    const from = dayParam("from", periodOf("month", now).from);
    const last = dayParam("to", now);
    period = {
      from: periodOf("day", from).from,
      to: periodOf("day", Math.max(from, last)).to,
    };
  } else period = periodOf(choice, at);

  const change = (changes: Record<string, string | null>, replace = true) => {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(changes))
      if (value === null) next.delete(name);
      else next.set(name, value);
    setParams(next, { replace });
  };
  return { choice, project, period, change, now };
}

export function StatisticsPage() {
  const allWork = useStore((s) => s.work);
  const goals = useStore((s) => s.goals);
  const isMe = useStore((s) => s.isMe);
  const { choice, project, period, change, now } = useChoice();
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const unit = barUnit(choice, period);

  const { from, to } = period;
  const { items, numbers, bars, times } = useMemo(() => {
    const work = inPeriod(
      allWork.filter((w) => isIn(w.label, project)),
      { from, to },
    );
    const bars = parts({ from, to }, unit);
    return {
      items: split(work, project),
      numbers: summary(work, perDay(work)),
      bars,
      times: timeIn(work, bars),
    };
  }, [allWork, project, from, to, unit]);

  const show = (changes: Record<string, string | null>, replace?: boolean) => {
    setSelectedBar(null);
    change(changes, replace);
  };
  const canStep = choice !== "all" && choice !== "custom";
  const selected = selectedBar === null ? undefined : bars[selectedBar];

  return (
    <div className="flex flex-col pb-4">
      <div className="flex items-center gap-2 p-2">
        <select
          aria-label="period"
          className="select select-bordered select-sm py-0"
          value={choice}
          onChange={(ev) => {
            const next = ev.target.value as Choice;
            show(
              next === "custom"
                ? { show: next, from: dayOf(from), to: dayOf(to - 1) }
                : // go to the part of the period that is closest to today
                  { show: next, at: String(Math.min(now, to - 1)) },
            );
          }}
        >
          {choices.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {canStep && (
          <button
            aria-label="earlier"
            className="btn btn-square btn-sm"
            onClick={() =>
              show({ at: String(periodOf(choice, from, -1).from) })
            }
          >
            <ChevronLeftIcon className="w-5" />
          </button>
        )}
        {choice === "custom" ? (
          <div className="flex min-w-0 grow flex-wrap items-center gap-1">
            {(["from", "to"] as const).map((name) => (
              <input
                key={name}
                type="date"
                aria-label={name}
                className="input input-bordered input-sm min-w-0 px-1"
                value={dayOf(name === "from" ? from : to - 1)}
                onChange={(ev) =>
                  ev.target.value && show({ [name]: ev.target.value })
                }
              />
            ))}
          </div>
        ) : (
          <span className="grow text-center text-sm">
            {describePeriod(period, choice === "all" ? "range" : choice)}
          </span>
        )}
        {canStep && (
          <button
            aria-label="later"
            className="btn btn-square btn-sm"
            disabled={to > now}
            onClick={() => show({ at: String(to) })}
          >
            <ChevronRightIcon className="w-5" />
          </button>
        )}
      </div>

      {project && (
        <nav aria-label="project" className="px-3 pb-1 text-sm">
          <button
            className="underline"
            onClick={() => show({ project: null }, false)}
          >
            All
          </button>
          {levels(project).map((path) => (
            <span key={path}>
              {" › "}
              {path === project ? (
                <b>{path.split(": ").at(-1)}</b>
              ) : (
                <button
                  className="underline"
                  onClick={() => show({ project: path }, false)}
                >
                  {path.split(": ").at(-1)}
                </button>
              )}
            </span>
          ))}
        </nav>
      )}

      <div className="px-3">
        <div className="text-3xl font-bold">{formatDuration(numbers.ms)}</div>
        <div className="text-sm opacity-70">
          {numbers.days === 0
            ? "No work in this period"
            : `on ${numbers.days} ${numbers.days === 1 ? "day" : "days"}, ${formatDuration(numbers.ms / numbers.days)} per day, ${numbers.entries} ${numbers.entries === 1 ? "entry" : "entries"}`}
        </div>
      </div>

      {choice === "month" && (
        <Goal
          key={project}
          project={project}
          goal={goals.get(project) ?? 0}
          done={numbers.ms}
          month={period}
          canEdit={isMe}
        />
      )}

      {numbers.ms === 0 ? (
        <div className="flex flex-col items-center p-12 opacity-70">
          <ChartPieIcon className="m-2 h-16 w-16" />
          <p>Once you track time here, you see where it went.</p>
        </div>
      ) : (
        <>
          <Bars
            bars={bars}
            times={times}
            unit={unit}
            selected={selectedBar}
            onSelect={setSelectedBar}
          />
          <p className="flex min-h-8 items-center px-3 text-sm" role="status">
            {selected && (
              <>
                <span className="grow">
                  {describePeriod(selected, unit)}:{" "}
                  {formatDuration(times[selectedBar!])}
                </span>
                {unit !== "day" && unit !== "quarter" && (
                  <button
                    className="underline"
                    onClick={() =>
                      show({ show: unit, at: String(selected.from) }, false)
                    }
                  >
                    Open this {unit}
                  </button>
                )}
              </>
            )}
          </p>
          <ProjectList
            items={items}
            project={project}
            onOpen={(path) => show({ project: path }, false)}
          />
        </>
      )}
      <div className="divider">Current Year</div>
      <ActivityMap />
    </div>
  );
}
