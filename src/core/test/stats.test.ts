import { afterEach, beforeEach, expect, test } from "vitest";
import {
  calendar,
  cleanLabel,
  colorsOf,
  goalFor,
  goalProgress,
  inPeriod,
  isIn,
  levels,
  parts,
  periodOf,
  slices,
  slicesIn,
  split,
  suggest,
  summary,
  timeIn,
  timeOfDay,
  type Unit,
  type Work,
} from "../stats";
import { clockTime, dayOf, last, perDay } from "../time";
import { HOUR, random, T0 } from "./helpers";

const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = "Europe/Berlin";
});
afterEach(() => {
  process.env.TZ = zone;
});

const work = (list: [string, number][]): Work[] => {
  let at = T0;
  return list.map(([label, hours], i) => {
    const start = at;
    at += hours * HOUR;
    return { id: String(i), label, start, end: at };
  });
};

test("a colon needs a space to separate levels", () => {
  expect(levels("a: b: c")).toEqual(["a", "a: b", "a: b: c"]);
  expect(levels("meeting 10:30")).toEqual(["meeting 10:30"]);
  expect(isIn("website: hosting", "website")).toBe(true);
  expect(isIn("website 2", "website")).toBe(false);
  expect(isIn("websites: x", "website")).toBe(false);
  expect(isIn("anything", "")).toBe(true);
});

test("an unfinished level is left out of a new label", () => {
  expect(cleanLabel(" website: ")).toBe("website");
  expect(cleanLabel("a: b:")).toBe("a: b");
  expect(cleanLabel("at 10:30")).toBe("at 10:30");
  expect(cleanLabel(": ")).toBe("");
});

test("time is split level by level", () => {
  const w = work([
    ["website: relaunch: build", 3],
    ["mail", 2],
    ["website", 1],
    ["website: hosting", 5],
    ["website: relaunch", 1],
  ]);
  const show = (project?: string) =>
    split(w, project).map((p) => [p.path, p.name, p.ms / HOUR, p.hasMore]);
  expect(show()).toEqual([
    ["website", "website", 10, true],
    ["mail", "mail", 2, false],
  ]);
  expect(show("website")).toEqual([
    ["website: hosting", "hosting", 5, false],
    ["website: relaunch", "relaunch", 4, true],
    ["website", "website", 1, false],
  ]);
  expect(show("website: relaunch")).toEqual([
    ["website: relaunch: build", "build", 3, false],
    ["website: relaunch", "relaunch", 1, false],
  ]);
});

test("the parts of a project always add up to the project", () => {
  const r = random(8);
  const names = ["a", "b", "a: b", "c"];
  for (let run = 0; run < 100; run++) {
    const w = work(
      Array.from({ length: 30 }, () => [
        Array.from({ length: 1 + r.below(3) }, () => r.pick(names)).join(": "),
        1 + r.below(5),
      ]),
    );
    const check = (project: string, ms: number) => {
      const items = split(w, project);
      expect(items.reduce((s, i) => s + i.ms, 0)).toBe(ms);
      for (const i of items) if (i.hasMore) check(i.path, i.ms);
    };
    check("", summary(w, perDay(w)).ms);
  }
});

test("periods follow the calendar", () => {
  const show = (unit: Unit, day: string, steps = 0) => {
    const p = periodOf(unit, clockTime(day, 12, 0), steps);
    return [dayOf(p.from), dayOf(p.to - 1)];
  };
  expect(show("week", "2026-12-31")).toEqual(["2026-12-28", "2027-01-03"]);
  expect(show("week", "2027-01-03", 1)).toEqual(["2027-01-04", "2027-01-10"]);
  expect(show("month", "2026-03-31", -1)).toEqual(["2026-02-01", "2026-02-28"]);
  expect(show("quarter", "2026-01-15", -1)).toEqual([
    "2025-10-01",
    "2025-12-31",
  ]);
  expect(show("year", "2024-02-29", 1)).toEqual(["2025-01-01", "2025-12-31"]);
  // days on which the clocks change have 23 and 25 hours
  for (const [day, hours] of [
    ["2026-03-29", 23],
    ["2026-10-25", 25],
  ] as const) {
    const p = periodOf("day", clockTime(day, 12, 0));
    expect((p.to - p.from) / HOUR).toBe(hours);
  }
});

test("a period is split into parts without gaps", () => {
  const year = periodOf("year", T0);
  expect(parts(year, "day")).toHaveLength(365);
  expect(parts(year, "month")).toHaveLength(12);
  const weeks = parts(year, "week");
  expect(weeks).toHaveLength(53);
  weeks.forEach((w, i) => expect(w.from).toBe(weeks[i - 1]?.to ?? year.from));
  expect(last(weeks)!.to).toBe(year.to);
});

test("time per part adds up, also for pieces that cross its border", () => {
  const r = random(3);
  const year = periodOf("year", T0);
  const list: Work[] = [];
  let at = year.from;
  while (at < year.to) {
    at += r.below(40) * HOUR;
    const start = at;
    at += (1 + r.below(30)) * HOUR;
    list.push({ id: "x", label: "x", start, end: at });
  }
  const total = summary(inPeriod(list, year), new Map()).ms;
  for (const unit of ["day", "week", "month", "quarter", "year"] as const)
    expect(
      timeIn(r.shuffle(list), parts(year, unit)).reduce((a, b) => a + b, 0),
    ).toBe(total);
  const days = parts(year, "day");
  const expected = perDay(inPeriod(list, year));
  expect(timeIn(list, days)).toEqual(
    days.map((d) => expected.get(dayOf(d.from)) ?? 0),
  );
});

test("a summary counts days and entries, not pieces", () => {
  const w: Work[] = [
    { id: "a", label: "a", start: T0, end: T0 + HOUR },
    { id: "a", label: "a", start: T0 + 2 * HOUR, end: T0 + 3 * HOUR },
    { id: "b", label: "a", start: T0 + 24 * HOUR, end: T0 + 24 * HOUR + 1 },
  ];
  expect(summary(w, perDay(w))).toEqual({
    ms: 2 * HOUR + 1,
    days: 1,
    entries: 2,
  });
});

test("time of day adds up, also in nights when the clocks change", () => {
  for (const [day, next, twice] of [
    ["2026-03-28", "2026-03-29", 0],
    ["2026-10-24", "2026-10-25", 2 * HOUR],
  ] as const) {
    const start = clockTime(day, 22, 30);
    const end = clockTime(next, 5, 15);
    const hours = timeOfDay([{ id: "a", start, end }]);
    expect(hours.reduce((a, b) => a + b, 0)).toBe(end - start);
    expect(hours[22]).toBe(HOUR / 2);
    expect(hours[2]).toBe(twice);
    expect(hours[5]).toBe(HOUR / 4);
  }
});

test("a calendar has a block for each day, by the clock", () => {
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).getTime();
  const work = [
    { id: "1", label: "late", start: at(21, 23, 30), end: at(22, 1) },
    { id: "2", label: "early", start: at(22, 6, 15), end: at(22, 7) },
    { id: "3", label: "next week", start: at(28, 6), end: at(28, 7) },
  ];
  const days = calendar(work, periodOf("week", at(24, 12)));
  expect(days).toHaveLength(7);
  expect(
    days.map((d) => d.map((b) => [b.label, b.top, b.minutes])).slice(0, 2),
  ).toEqual([
    [["late", 1410, 30]],
    [
      ["late", 0, 60],
      ["early", 375, 45],
    ],
  ]);
  expect(days.slice(2).flat()).toEqual([]);
});

test("a calendar stays inside the day when the clocks change", () => {
  // both changes of 2026 in Europe; elsewhere these are normal days
  for (const [month, day] of [
    [2, 29],
    [9, 25],
  ] as const) {
    const { from, to } = periodOf("day", new Date(2026, month, day).getTime());
    const [blocks] = calendar([{ id: "1", label: "x", start: from, end: to }], {
      from,
      to,
    });
    expect(blocks![0]!.top + blocks![0]!.minutes).toBeLessThanOrEqual(1440);
    const [evening] = calendar(
      [{ id: "1", label: "x", start: to - 3_600_000, end: to }],
      { from, to },
    );
    expect(evening![0]).toMatchObject({ top: 23 * 60, minutes: 60 });
  }
});

test("the slices of each bar add up to the bar", () => {
  const w = work(
    Array.from({ length: 200 }, (_, i): [string, number] => [
      `p${(i * 7) % 11}: task ${i % 3}`,
      1 + ((i * 5) % 4),
    ]),
  );
  const pie = slices(split(w), colorsOf(w));
  const period = { from: w[0]!.start, to: last(w)!.end };
  const days = parts(period, "day");
  const stacks = slicesIn(w, pie, "", days);
  expect(stacks.map((s) => s.reduce((a, b) => a + b))).toEqual(
    pie.map(({ ms }) => ms),
  );
  expect(days.map((_, i) => stacks.reduce((a, s) => a + s[i]!, 0))).toEqual(
    timeIn(w, days),
  );
});

test("slices of a project with time of its own", () => {
  const w = work([
    ["web", 1],
    ["web: build", 2],
    ["other", 4],
    ["web: build: deep", 3],
  ]);
  const inside = w.filter(({ label }) => isIn(label, "web"));
  const pie = slices(split(inside, "web"), colorsOf(w, "web"));
  const all = [{ from: w[0]!.start, to: last(w)!.end }];
  expect(pie.map(({ name }) => name)).toEqual(["build", "web"]);
  expect(slicesIn(w, pie, "web", all)).toEqual([[5 * HOUR], [HOUR]]);
});

test("a pie has the biggest slices and one for the rest", () => {
  const w = work(
    Array.from({ length: 12 }, (_, i) => [`p${i}`, 20 - i] as [string, number]),
  );
  const items = split(w);
  const wanted = new Map(items.map(({ path }, i) => [path, i % 8]));
  const pie = slices(items, wanted);
  expect(pie.map((s) => s.name)).toEqual([
    ...["p0", "p1", "p2", "p3", "p4", "p5", "p6"],
    "5 others",
  ]);
  expect(pie.map((s) => s.color)).toEqual([0, 1, 2, 3, 4, 5, 6, -1]);
  expect(pie.reduce((sum, s) => sum + s.ms, 0)).toBe(summary(w, new Map()).ms);
  // eight items need no rest
  expect(last(slices(items.slice(0, 8), wanted))?.name).toBe("p7");
});

test("a project keeps its colour while others grow or are missing", () => {
  const w = work(
    Array.from({ length: 12 }, (_, i) => [`p${i}`, 1 + i] as [string, number]),
  );
  const colors = colorsOf(w);
  // in the order of first use, not of size
  expect([...colors.values()]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3]);
  expect(colorsOf([...w, ...work([["p0", 500]])])).toEqual(colors);

  const some = split(w).filter(({ path }) =>
    ["p2", "p4", "p10", "p11"].includes(path),
  );
  expect(slices(some, colors).map((s) => [s.name, s.color])).toEqual([
    ["p11", 3],
    ["p10", 2],
    ["p4", 4],
    // p10 is bigger and has its colour here
    ["p2", 0],
  ]);
});

test("the parts of a project have their own colours", () => {
  const w = work([
    ["a: x", 1],
    ["b", 1],
    ["a: y: z", 1],
    ["a", 1],
  ]);
  expect([...colorsOf(w, "a")]).toEqual([
    ["a: x", 0],
    ["a: y", 1],
    ["a", 2],
  ]);
});

test("a monthly goal grows with the weekdays", () => {
  // December 2026 has 23 weekdays, and the 24th is the 18th of them
  const month = periodOf("month", T0);
  expect(goalProgress(46, 30, month, T0)).toEqual({ left: 16, expected: 36 });
  expect(goalProgress(46, 50, month, month.to + 1)).toEqual({
    left: -4,
    expected: 46,
  });
  expect(goalProgress(46, 0, month, month.from - 1).expected).toBe(0);
});

test("a goal over several months counts each month once", () => {
  const goal = 46 * HOUR;
  const year = periodOf("year", T0);
  expect(goalFor(goal, year) / HOUR).toBeCloseTo(12 * 46);
  expect(goalFor(goal, periodOf("quarter", T0)) / HOUR).toBeCloseTo(3 * 46);
  // December 2026 has 23 weekdays: the 18th is a Friday, then a weekend
  const from = clockTime("2026-12-18", 0, 0);
  const day = (d: string) => clockTime(d, 0, 0);
  expect(goalFor(goal, { from, to: day("2026-12-19") })).toBe(2 * HOUR);
  expect(goalFor(goal, { from, to: day("2026-12-21") })).toBe(2 * HOUR);
  expect(goalFor(goal, { from, to: day("2026-12-22") })).toBe(4 * HOUR);
  // the end of one month and the start of the next, with different weekdays
  expect(
    goalFor(goal, { from: day("2026-11-30"), to: day("2026-12-02") }) / HOUR,
  ).toBeCloseTo(46 / 21 + 2 * 1);
  expect(goalFor(goal, { from, to: from })).toBe(0);
});

test("suggestions complete the level that is being typed", () => {
  const known = [
    "website: relaunch: build",
    "mail",
    "website: hosting",
    "review website",
    "Meeting 10:30",
  ];
  expect(suggest(known, "web")).toEqual([
    "website: ",
    "website: relaunch: build",
    "website: hosting",
    "review website",
  ]);
  expect(suggest(known, "website: ")).toEqual([
    "website: relaunch: ",
    "website: hosting",
    "website: relaunch: build",
  ]);
  expect(suggest(known, "WEBSITE: h")[0]).toBe("website: hosting");
  expect(suggest(known, "mail")).toEqual([]);
  expect(suggest(known, "meet")).toEqual(["Meeting 10:30"]);
  expect(suggest(known, "", 2)).toEqual(["website: relaunch: build", "mail"]);
  expect(suggest(known, "nothing like it")).toEqual([]);
});
