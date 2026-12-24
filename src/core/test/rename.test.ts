import { expect, test } from "vitest";
import { deliver, device, HOUR, T0, view } from "./helpers";

const withEntries = (labels: string[]) => {
  const t = device("a");
  const messages = labels.flatMap((label, i) =>
    t.add(
      { label, start: T0 + i * HOUR, end: T0 + (i + 1) * HOUR, isBreak: false },
      T0,
    ),
  );
  return { t, messages, labels: () => t.entries().map((e) => e.label) };
};

test("a project is renamed with everything in it, and nothing else", () => {
  const { t, labels } = withEntries([
    "web",
    "web: build",
    "web: docs: intro",
    "website",
    "other: web",
  ]);
  t.rename("web", "site", T0);
  expect(labels()).toEqual([
    "site",
    "site: build",
    "site: docs: intro",
    "website",
    "other: web",
  ]);
});

test("projects can move up, down and into each other", () => {
  const { t, labels } = withEntries(["a: b: c", "a: x", "d"]);
  t.rename("a: b", "a", T0);
  expect(labels()).toEqual(["a: c", "a: x", "d"]);
  t.rename("d", "d: e", T0);
  expect(labels()).toEqual(["a: c", "a: x", "d: e"]);
  t.rename("a", "d", T0);
  expect(labels()).toEqual(["d: c", "d: x", "d: e"]);
});

test("a deleted entry has the new name when it is restored", () => {
  const { t, labels } = withEntries(["a"]);
  const { id } = t.entries()[0]!;
  t.delete(id, T0);
  t.rename("a", "b", T0);
  t.restore(id, T0);
  expect(labels()).toEqual(["b"]);
});

test("the entries of others keep their name", () => {
  const { t } = withEntries(["a"]);
  deliver(t, device("b", "dana").start("a", T0));
  t.rename("a", "b", T0);
  expect(t.entriesOf("me")[0]!.label).toBe("b");
  expect(t.entriesOf("dana")[0]!.label).toBe("a");
});

test("goals move along, but do not replace one that is there", () => {
  const { t } = withEntries(["a: x", "b"]);
  t.setGoal("", 100, T0);
  t.setGoal("a", 10, T0);
  t.setGoal("a: x", 5, T0);
  t.rename("a", "c", T0);
  expect([...t.goals("me")].sort()).toEqual([
    ["", 100],
    ["c", 10],
    ["c: x", 5],
  ]);
  t.setGoal("b", 20, T0);
  t.rename("c", "b", T0);
  expect([...t.goals("me")].sort()).toEqual([
    ["", 100],
    ["b", 20],
    ["b: x", 5],
  ]);
  // into itself, where the old name is used again
  t.rename("b", "b: x", T0);
  expect([...t.goals("me")].sort()).toEqual([
    ["", 100],
    ["b: x", 20],
    ["b: x: x", 5],
  ]);
});

test("a device that was offline meanwhile ends up with the same names", () => {
  const { t, messages } = withEntries(["a: one", "a: two"]);
  const other = device("b");
  deliver(other, messages);
  const rename = t.rename("a", "b", T0 + HOUR);
  const [first] = other.entries();
  const later = [
    ...other.change(first!.id, { label: "a: three" }, T0 + 2 * HOUR),
    ...other.start("a: new", T0 + 2 * HOUR),
  ];
  deliver(t, later);
  deliver(other, rename);
  expect(view(t)).toBe(view(other));
  // the later edit wins, and what was started with the old name keeps it
  expect(t.entries().map((e) => e.label)).toEqual([
    "a: three",
    "b: two",
    "a: new",
  ]);
});
