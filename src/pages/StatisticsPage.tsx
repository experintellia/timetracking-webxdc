import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChartPieIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bars } from "../components/stats/Bars";
import { Calendar } from "../components/stats/Calendar";
import { Balance, Goal } from "../components/stats/Goal";
import { Heatmap } from "../components/stats/Heatmap";
import { Pie } from "../components/stats/Pie";
import { Section } from "../components/stats/Section";
import { TimeOfDay } from "../components/stats/TimeOfDay";
import { drawPicture } from "../components/stats/picture";
import { ProjectList } from "../components/stats/ProjectList";
import {
  barUnit,
  describeHours,
  describeMost,
  nameOfBars,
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
  slicesIn,
  split,
  summary,
  timeIn,
  timeOfDay,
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
  const { work, items, pie, stacks, numbers, bars, times, hours } =
    useMemo(() => {
      const work = inPeriod(projectWork, { from, to });
      const items = split(work, project);
      const bars = parts({ from, to }, unit);
      const pie = slices(items, colorsOf(projectWork, project));
      return {
        work,
        items,
        pie,
        stacks: slicesIn(work, pie, project, bars),
        numbers: summary(work, perDay(work)),
        bars,
        times: timeIn(work, bars),
        hours: timeOfDay(work),
      };
    }, [projectWork, project, from, to, unit]);
  const [selectedSlice, setSelectedSlice] = useState<number | null>(null);
  // also when the back button changes what is shown
  useEffect(() => {
    setSelectedBar(null);
    setSelectedSlice(null);
  }, [project, from, to]);
  // someone else has other projects
  const person = useStore((s) => s.person);
  const lastPerson = useRef(person);
  useEffect(() => {
    if (person !== lastPerson.current && project) change({ project: null });
    lastPerson.current = person;
  }, [person]);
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
  const year = periodOf("year", Math.min(now, to - 1));
  const hoursInYear = useMemo(
    () =>
      timeIn(inPeriod(projectWork, { from: year.from, to: year.to }), [
        { from: year.from, to: year.to },
      ])[0],
    [projectWork, year.from, year.to],
  );
  const goal = goals.get(project) ?? 0;
  const most = items.reduce((a, b) => (b.ms > a.ms ? b : a), items[0]);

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
      bars:
        choice === "day"
          ? undefined
          : { bars, times, unit, stacks, slices: pie },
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
        {canStep && (
          <button
            aria-label="earlier"
            className="btn btn-square btn-ghost btn-sm"
            onClick={goEarlier}
          >
            <ChevronLeftIcon className="w-5" />
          </button>
        )}
        <div className="flex min-w-0 grow flex-wrap items-center justify-center gap-1">
          {/* The list of the phone opens when the name of the period is tapped. */}
          <label className="relative flex min-h-8 items-center gap-1 px-2 text-center font-semibold focus-within:outline focus-within:outline-2">
            {choice === "custom" ? "Custom" : periodName}
            <ChevronDownIcon className="w-4 shrink-0" />
            <select
              aria-label="period"
              className="absolute inset-0 w-full cursor-pointer appearance-none text-base opacity-0"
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
          </label>
          {choice === "custom" && (
            <div className="flex w-full gap-2 px-2">
              {(["from", "to"] as const).map((name) => (
                <input
                  key={name}
                  type="date"
                  aria-label={name}
                  className="input input-bordered min-w-0 flex-1 px-2"
                  value={dayOf(name === "from" ? from : to - 1)}
                  onChange={(ev) =>
                    ev.target.value && change({ [name]: ev.target.value })
                  }
                />
              ))}
            </div>
          )}
        </div>
        {canStep && (
          <button
            aria-label="later"
            className="btn btn-square btn-ghost btn-sm disabled:bg-transparent"
            disabled={!canGoLater}
            onClick={goLater}
          >
            <ChevronRightIcon className="w-5" />
          </button>
        )}
      </div>

      {project && (
        <nav aria-label="project" className="flex gap-3 px-4 pb-1 text-sm">
          <div className="min-w-0 grow break-words">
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

      <div className="px-4 pb-6">
        <h1 className="text-4xl font-bold">{formatDuration(numbers.ms)}</h1>
        <div className="text-sm text-[--chart-muted]">{details}</div>
      </div>

      {numbers.ms === 0 ? (
        <div className="flex flex-col items-center p-12 text-[--chart-muted]">
          <ChartPieIcon className="m-2 h-16 w-16" />
          <p>Once you track time here, you see where it went.</p>
        </div>
      ) : (
        <>
          <Section
            name="projects"
            title={project ? "Tasks" : "Projects"}
            hint={`${most.name} ${Math.round((most.ms / numbers.ms) * 100)}%`}
          >
            <div className="flex flex-wrap items-start justify-center gap-x-5 gap-y-3">
              {pie.length > 1 && (
                <Pie
                  slices={pie}
                  selected={selectedSlice}
                  onSelect={setSelectedSlice}
                />
              )}
              <ProjectList
                items={items}
                slices={pie}
                project={project}
                onOpen={(path) => change({ project: path }, false)}
              />
            </div>
            {slice && (
              <p className="pt-2 text-sm" role="status">
                {slice.name}: {formatDuration(slice.ms)},{" "}
                {Math.round((slice.ms / numbers.ms) * 100)}%
              </p>
            )}
          </Section>
          {choice !== "day" && (
            <Section
              name="bars"
              title={nameOfBars(unit)}
              hint={describeMost(bars, times, unit)}
            >
              <Bars
                bars={bars}
                times={times}
                stacks={stacks}
                slices={pie}
                selectedSlice={selectedSlice}
                unit={unit}
                selected={selectedBar}
                onSelect={setSelectedBar}
              />
              {selected && (
                <p className="flex pt-2 text-sm" role="status">
                  <span className="grow">
                    {describePeriod(selected, unit)}:{" "}
                    {formatDuration(times[selectedBar!])}
                  </span>
                  {unit !== "quarter" && (
                    <button
                      className="underline"
                      onClick={() =>
                        change({ show: unit, at: String(selected.from) }, false)
                      }
                    >
                      Open this {unit}
                    </button>
                  )}
                </p>
              )}
            </Section>
          )}
          {(choice === "day" || choice === "week") && (
            <Section name="calendar" title="Calendar">
              <Calendar
                key={from}
                work={work}
                period={period}
                project={project}
                slices={pie}
                canEdit={isMe}
                onOpenDay={(time) =>
                  change({ show: "day", at: String(time) }, false)
                }
              />
            </Section>
          )}
          {choice !== "day" && (
            <Section
              name="time-of-day"
              title="Time of day"
              hint={describeHours(hours)}
            >
              <TimeOfDay work={work} days={numbers.days} />
            </Section>
          )}
        </>
      )}
      {choice === "month" && (goal > 0 || isMe) && (
        <Section
          name="goal"
          title="Goal"
          hint={
            goal
              ? `${Math.round((numbers.ms / (goal * 3_600_000)) * 100)}% of ${goal} h`
              : "none"
          }
        >
          <Goal
            key={project}
            project={project}
            goal={goal}
            done={numbers.ms}
            month={period}
            canEdit={isMe}
          />
        </Section>
      )}
      {(choice === "quarter" || choice === "year" || choice === "all") &&
        goal > 0 &&
        projectWork.length > 0 && (
          <Section name="goal" title="Goal" hint={`${goal} h per month`}>
            <Balance
              goal={goal}
              done={numbers.ms}
              period={period}
              first={projectWork[0]?.start}
            />
          </Section>
        )}
      <Section
        name="year"
        title="Whole year"
        hint={`${Math.round(hoursInYear / 3_600_000).toLocaleString()} h in ${new Date(year.from).getFullYear()}`}
      >
        <Heatmap
          work={projectWork}
          year={year}
          shown={period}
          onOpenWeek={(time) =>
            change({ show: "week", at: String(time) }, false)
          }
        />
      </Section>
      {numbers.ms > 0 && (
        <Section name="send" title="Send" hint="picture, spreadsheet, CSV">
          <div className="flex flex-wrap gap-2">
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
        </Section>
      )}
    </div>
  );
}
