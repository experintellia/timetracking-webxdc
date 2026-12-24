import { expect, test } from "vitest";
import { fixesFor } from "../fixes";
import { countOnce } from "../time";
import type { Tracker } from "../tracker";
import { device, HOUR, random, T0 } from "./helpers";

const NOW = T0 + 100 * HOUR;
const add = (t: Tracker, label: string, start: number, end?: number) =>
  t.add(
    {
      label,
      start: T0 + start * HOUR,
      end: end && T0 + end * HOUR,
      isBreak: false,
    },
    NOW,
  );
const shown = (t: Tracker) =>
  t
    .entries()
    .map((e) => [e.label, (e.start - T0) / HOUR, e.end && (e.end - T0) / HOUR]);
const offered = (t: Tracker) =>
  t.issues("me", NOW).flatMap((i) => fixesFor(t, i));
const apply = (t: Tracker, kind: string) => {
  const fix = offered(t).find((f) => f.kind === kind);
  if (!fix) throw new Error("not offered: " + kind);
  return t.fix(fix, NOW);
};

test("two entries that overlap partly", () => {
  for (const [kind, a, b] of [
    ["end-at-next", [0, 2], [2, 4]],
    ["start-after", [0, 3], [3, 4]],
  ] as const) {
    const t = device("a");
    add(t, "a", 0, 3);
    add(t, "b", 2, 4);
    expect(offered(t).map((f) => f.kind)).toEqual([
      "end-at-next",
      "start-after",
    ]);
    apply(t, kind);
    expect(shown(t)).toEqual([
      ["a", ...a],
      ["b", ...b],
    ]);
    expect(t.issues("me", NOW)).toEqual([]);
  }
});

test("an entry inside another one: the outer one is split in one update", () => {
  const t = device("a");
  add(t, "outer", 0, 5);
  add(t, "inner", 1, 2);
  expect(apply(t, "split")).toHaveLength(1);
  expect(shown(t)).toEqual([
    ["outer", 0, 1],
    ["inner", 1, 2],
    ["outer", 2, 5],
  ]);
  expect(t.issues("me", NOW)).toEqual([]);
});

test("a forgotten timer ends when the next task starts, if that was soon", () => {
  const t = device("a");
  add(t, "open", 0);
  add(t, "next", 3, 4);
  add(t, "open again", 5);
  add(t, "days later", 60, 61);
  expect(offered(t)).toHaveLength(1);
  apply(t, "end-at-next");
  expect(shown(t)[0]).toEqual(["open", 0, 3]);
  expect(t.issues("me", NOW).map((i) => i.kind)).toEqual(["never-stopped"]);
});

test("a long entry can be confirmed, until it gets longer", () => {
  const t = device("a");
  add(t, "night train", 0, 14);
  apply(t, "accept");
  expect(t.issues("me", NOW)).toEqual([]);
  const { id } = t.entries()[0]!;
  t.change(id, { end: T0 + 13 * HOUR }, NOW + 1);
  expect(t.issues("me", NOW)).toEqual([]);
  t.change(id, { end: T0 + 20 * HOUR }, NOW + 2);
  expect(t.issues("me", NOW).map((i) => i.kind)).toEqual(["very-long"]);
  // once confirmed, its overlaps are listed like any other
  apply(t, "accept");
  add(t, "call", 1, 2);
  expect(t.issues("me", NOW).map((i) => i.kind)).toEqual(["overlap"]);
});

test("start and end can be swapped", () => {
  const t = device("a");
  add(t, "backwards", 3, 1);
  apply(t, "swap");
  expect(shown(t)).toEqual([["backwards", 1, 3]]);
  expect(t.issues("me", NOW)).toEqual([]);
});

test("every fix solves its issue and never adds time", () => {
  const r = random(5);
  for (let run = 0; run < 300; run++) {
    const t = device("a");
    for (let i = 0; i < 6; i++) {
      const start = r.below(20);
      add(
        t,
        "e" + i,
        start,
        r.chance(0.1) ? undefined : start + 1 + r.below(8),
      );
    }
    const total = () =>
      countOnce(t.spans("me", NOW)).reduce(
        (sum, p) => sum + p.end - p.start,
        0,
      );
    for (let step = 0; step < 40; step++) {
      const options = t
        .issues("me", NOW)
        .flatMap((issue) => fixesFor(t, issue).map((fix) => ({ issue, fix })));
      if (!options.length) break;
      const { issue, fix } = r.pick(options);
      const before = total();
      t.fix(fix, NOW + step);
      expect(t.issues("me", NOW)).not.toContainEqual(issue);
      if (issue.kind === "overlap") expect(total()).toBeLessThanOrEqual(before);
    }
    // what is left has no obvious solution
    for (const issue of t.issues("me", NOW))
      expect(fixesFor(t, issue)).toEqual([]);
  }
});
