import { expect, test } from "vitest";
import { describeIssue, issuesByEntry, labelLookup } from "./issues";
import { deliver, device, HOUR, idOf, MINUTE, T0 } from "./core/test/helpers";

// the store reads this when it is loaded
(globalThis as any).localStorage ??= { getItem: () => null };
const { viewOf } = await import("./store");

test("the running timer stays open and shared time counts once", () => {
  const t = device("a");
  t.add({ label: "long", start: T0, end: T0 + 2 * HOUR, isBreak: false }, T0);
  t.add(
    { label: "lunch", start: T0 + HOUR, end: T0 + 1.5 * HOUR, isBreak: true },
    T0,
  );
  t.start("now", T0 + 3 * HOUR);
  const now = T0 + 4 * HOUR;
  const view = viewOf(t, "me", now);

  expect(view.running?.label).toBe("now");
  expect(view.openEntries).toEqual([view.running]);
  expect(view.trackedEntries.map((e) => [e.label, e.duration])).toEqual([
    ["long", HOUR],
    ["long", 0.5 * HOUR],
    ["now", undefined],
  ]);
  expect(view.labels.map((l) => l.label)).toEqual(["now", "long"]);
});

test("one person is shown at a time, and deleted entries do not count", () => {
  const t = device("a");
  const id = idOf(t.start("mine", T0));
  t.delete(id, T0 + MINUTE);
  deliver(t, device("b", "dana").start("hers", T0));

  const mine = viewOf(t, "me", T0 + HOUR);
  expect(mine.entries.map((e) => [e.label, e.deleted])).toEqual([
    ["mine", true],
  ]);
  expect(mine.openEntries).toEqual([]);
  expect(mine.trackedEntries).toEqual([]);
  expect(mine.labels).toEqual([]);
  expect(mine.monthsWithEntries).toEqual([]);
  expect(viewOf(t, "dana", T0 + HOUR).running?.label).toBe("hers");
});

test("both sides of an overlap are explained", () => {
  const t = device("a");
  const a = idOf(
    t.add({ label: "one", start: T0, end: T0 + HOUR, isBreak: false }, T0),
  );
  const b = idOf(
    t.add(
      {
        label: "two",
        start: T0 + 45 * MINUTE,
        end: T0 + 2 * HOUR,
        isBreak: false,
      },
      T0,
    ),
  );
  const { issues, entries } = viewOf(t, "me", T0 + 3 * HOUR);
  const byEntry = issuesByEntry(issues);
  const note = (id: string) =>
    byEntry
      .get(id)
      ?.map((issue) => describeIssue(issue, id, labelLookup(entries)));
  expect(note(a)).toEqual(['Overlaps with "two" (15 min, counted once)']);
  expect(note(b)).toEqual(['Overlaps with "one" (15 min, counted once)']);
});
