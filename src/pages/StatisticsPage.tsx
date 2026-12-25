import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChartPieIcon,
} from "@heroicons/react/24/outline";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bars } from "../components/stats/Bars";
import { Calendar } from "../components/stats/Calendar";
import { Balance, Goal } from "../components/stats/Goal";
import { Heatmap } from "../components/stats/Heatmap";
import { Pie } from "../components/stats/Pie";
import { TimeOfDay } from "../components/stats/TimeOfDay";
import { drawPicture } from "../components/stats/picture";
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
  colorsOf,
  dayOf,
  inPeriod,
  isIn,
  lastLevel,
  levels,
  parts,
  perDay,
  periodOf,
  slices,
  split,
  summary,
  timeIn,
  type Period,
} from "../core";
import { RenameDialog } from "../components/stats/RenameDialog";
import { export_picture, export_table } from "../imex";
import { getSpans, useStore } from "../store";
import { useSwipe } from "../useSwipe";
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
  // whose times these are, for a picture of someone else's
  const someone = useStore((s) =>
    s.isMe ? "" : (s.people.find(({ id }) => id === s.person)?.name ?? ""),
  );
  const { choice, project, period, change, now } = useChoice();
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const unit = barUnit(choice, period);

  const { from, to } = period;
  // everything about the project, in all periods
  const projectWork = useMemo(
    () => allWork.filter((w) => isIn(w.label, project)),
    [allWork, project],
  );
  const { work, items, pie, numbers, bars, times } = useMemo(() => {
    const work = inPeriod(projectWork, { from, to });
    const items = split(work, project);
    const bars = parts({ from, to }, unit);
    return {
      work,
      items,
      pie: slices(items, colorsOf(projectWork, project)),
      numbers: summary(work, perDay(work)),
      bars,
      times: timeIn(work, bars),
    };
  }, [projectWork, project, from, to, unit]);
  const [selectedSlice, setSelectedSlice] = useState<number | null>(null);
  // also when the back button changes what is shown
  useEffect(() => {
    setSelectedBar(null);
    setSelectedSlice(null);
  }, [project, from, to]);
  const [renaming, setRenaming] = useState(false);
  // opening something starts at its top, not where the button was
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView();
  }, [choice, project]);
  const slice = selectedSlice === null ? undefined : pie[selectedSlice];

  const canStep = choice !== "all" && choice !== "custom";
  const canGoLater = canStep && to <= now;
  const goEarlier = () =>
    canStep && change({ at: String(periodOf(choice, from, -1).from) });
  const goLater = () => canGoLater && change({ at: String(to) });
  const swipe = useSwipe((direction) => {
    const later = direction === "left";
    if (!(later ? canGoLater : canStep)) return;
    if (later) goLater();
    else goEarlier();
    // the new period comes in from the side it was on
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      top.current?.animate?.(
        [
          { transform: `translateX(${later ? 30 : -30}%)`, opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 180, easing: "ease-out" },
      );
  });
  const selected = selectedBar === null ? undefined : bars[selectedBar];

  const entryCount = `${numbers.entries} ${numbers.entries === 1 ? "entry" : "entries"}`;
  const details =
    numbers.days === 0
      ? "No work in this period"
      : choice === "day"
        ? entryCount
        : `on ${numbers.days} ${numbers.days === 1 ? "day" : "days"}, ${formatDuration(numbers.ms / numbers.days)} per day, ${entryCount}`;
  const calendar = (
    <Calendar
      key={from}
      work={work}
      period={period}
      project={project}
      slices={pie}
      canEdit={isMe}
      onOpenDay={(time) => change({ show: "day", at: String(time) }, false)}
    />
  );

  const periodName = describePeriod(
    period,
    choice === "all" || choice === "custom" ? "range" : choice,
  );
  const sendPicture = async () => {
    const blob = await drawPicture(top.current!, {
      title: [someone, project || (someone ? "" : "Time tracked")]
        .filter(Boolean)
        .join(", "),
      period: periodName,
      total: formatDuration(numbers.ms),
      details,
      bars: choice === "day" ? undefined : { bars, times, unit },
      slices: pie.length > 1 ? pie : undefined,
      year:
        choice === "year"
          ? { days: parts(period, "day"), work: projectWork }
          : undefined,
    });
    export_picture(blob, project);
  };

  return (
    <div ref={top} className="flex min-h-full flex-col pb-4" {...swipe}>
      <div className="flex items-center gap-2 p-2">
        <select
          aria-label="period"
          className="select select-bordered select-sm py-0"
          value={choice}
          onChange={(ev) => {
            const next = ev.target.value as Choice;
            change(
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
            onClick={goEarlier}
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
                  ev.target.value && change({ [name]: ev.target.value })
                }
              />
            ))}
          </div>
        ) : (
          <span className="grow text-center text-sm">{periodName}</span>
        )}
        {canStep && (
          <button
            aria-label="later"
            className="btn btn-square btn-sm"
            disabled={!canGoLater}
            onClick={goLater}
          >
            <ChevronRightIcon className="w-5" />
          </button>
        )}
      </div>

      {project && (
        <nav aria-label="project" className="flex px-3 pb-1 text-sm">
          <div className="grow">
            <button
              className="underline"
              onClick={() => change({ project: null }, false)}
            >
              All
            </button>
            {levels(project).map((path) => (
              <span key={path}>
                {" › "}
                {path === project ? (
                  <b>{lastLevel(path)}</b>
                ) : (
                  <button
                    className="underline"
                    onClick={() => change({ project: path }, false)}
                  >
                    {lastLevel(path)}
                  </button>
                )}
              </span>
            ))}
          </div>
          {isMe && (
            <button
              className="shrink-0 self-start underline"
              onClick={() => setRenaming(true)}
            >
              Rename
            </button>
          )}
        </nav>
      )}
      {renaming && (
        <RenameDialog
          project={project}
          onClose={(to) => {
            setRenaming(false);
            if (to) change({ project: to });
          }}
        />
      )}

      <div className="px-3">
        <div className="text-3xl font-bold">{formatDuration(numbers.ms)}</div>
        <div className="text-sm opacity-70">{details}</div>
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

      {(choice === "quarter" || choice === "year" || choice === "all") && (
        <Balance
          goal={goals.get(project) ?? 0}
          done={numbers.ms}
          period={period}
          first={projectWork[0]?.start}
        />
      )}

      {numbers.ms === 0 ? (
        <div className="flex flex-col items-center p-12 opacity-70">
          <ChartPieIcon className="m-2 h-16 w-16" />
          <p>Once you track time here, you see where it went.</p>
        </div>
      ) : (
        <>
          {choice !== "day" && (
            <>
              <Bars
                bars={bars}
                times={times}
                unit={unit}
                selected={selectedBar}
                onSelect={setSelectedBar}
              />
              <p
                className="flex min-h-8 items-center px-3 text-sm"
                role="status"
              >
                {selected && (
                  <>
                    <span className="grow">
                      {describePeriod(selected, unit)}:{" "}
                      {formatDuration(times[selectedBar!])}
                    </span>
                    {unit !== "quarter" && (
                      <button
                        className="underline"
                        onClick={() =>
                          change(
                            { show: unit, at: String(selected.from) },
                            false,
                          )
                        }
                      >
                        Open this {unit}
                      </button>
                    )}
                  </>
                )}
              </p>
            </>
          )}
          {choice === "day" && calendar}
          {pie.length > 1 && (
            <>
              <Pie
                slices={pie}
                selected={selectedSlice}
                onSelect={setSelectedSlice}
              />
              {slice && (
                <p className="px-3 text-center text-sm" role="status">
                  {slice.name}: {formatDuration(slice.ms)},{" "}
                  {Math.round((slice.ms / numbers.ms) * 100)}%
                </p>
              )}
            </>
          )}
          <ProjectList
            items={items}
            slices={pie}
            project={project}
            onOpen={(path) => change({ project: path }, false)}
          />
          {choice === "week" && calendar}
          {choice !== "day" && <TimeOfDay work={work} days={numbers.days} />}
          <div className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="grow">
              Send this time{project && " for this project"} as
            </span>
            <button className="btn btn-sm" onClick={sendPicture}>
              Picture
            </button>
            {(["ods", "csv"] as const).map((format) => (
              <button
                key={format}
                className="btn btn-sm"
                onClick={() =>
                  export_table(format, getSpans(from, to), project)
                }
              >
                {format === "ods" ? "Spreadsheet" : "CSV"}
              </button>
            ))}
          </div>
        </>
      )}
      <Heatmap
        work={projectWork}
        year={periodOf("year", Math.min(now, to - 1))}
        shown={period}
        onOpenWeek={(time) => change({ show: "week", at: String(time) }, false)}
      />
    </div>
  );
}
