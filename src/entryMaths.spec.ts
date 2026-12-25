import { test, expect } from "vitest";
import {
  getEntriesTouchingTimeframe,
  isEntryTouchingTimeframe,
  lastFreeTime,
} from "./entryMaths";
import type { TaskEntry } from "./store";

const entry: TaskEntry = {
  id: "no id",
  label: "test",
  start: 5_000,
  end: 10_000,
};
// {} is timeframe, [] is entry
test("isEntryTouchingTimeframe [ { ] }", () => {
  expect(isEntryTouchingTimeframe(entry, 6_000, 11_000)).toBe(true);
});

test("isEntryTouchingTimeframe { [] }", () => {
  expect(isEntryTouchingTimeframe(entry, 4_000, 12_000)).toBe(true);
});

test("isEntryTouchingTimeframe { [ } ]", () => {
  expect(isEntryTouchingTimeframe(entry, 4_000, 7_000)).toBe(true);
});

test("isEntryTouchingTimeframe [] {}", () => {
  expect(isEntryTouchingTimeframe(entry, 12_000, 14_000)).toBe(false);
});

test("isEntryTouchingTimeframe {} []", () => {
  expect(isEntryTouchingTimeframe(entry, 2_000, 4_000)).toBe(false);
});

const entries: TaskEntry[] = [
  {
    id: "1",
    label: "test",
    start: 5_000,
    end: 10_000,
    duration: 5_000,
  },
  {
    id: "2",
    label: "build",
    start: 11_000,
    end: 12_000,
    duration: 1_000,
  },
  {
    id: "3",
    label: "compile",
    start: 17_000,
    end: 22_000,
    duration: 5_000,
  },
];

test("getEntriesTouchingTimeframe", () => {
  expect(getEntriesTouchingTimeframe(entries, 11_000, 14_000)).toStrictEqual([
    entries[1],
  ]);
  expect(getEntriesTouchingTimeframe(entries, 11_000, 18_000)).toStrictEqual([
    entries[1],
    entries[2],
  ]);
  expect(getEntriesTouchingTimeframe(entries, 11_000, 30_000)).toStrictEqual([
    entries[1],
    entries[2],
  ]);
  expect(getEntriesTouchingTimeframe(entries, 9_000, 30_000)).toStrictEqual([
    entries[0],
    entries[1],
    entries[2],
  ]);
});

// start and end outside
const entries2 = [
  {
    id: "3",
    label: "compile",
    start: 11_000,
    end: 2_211_000,
    duration: 2_200_000,
  },
];

test("getEntriesTouchingTimeframe start and end outside", () => {
  expect(getEntriesTouchingTimeframe(entries2, 40_000, 45_000)).toStrictEqual([
    entries2[0],
  ]);
});
test("getEntriesTouchingTimeframe start outside, no end", () => {
  const entries2: TaskEntry[] = [
    {
      id: "3",
      label: "compile",
      start: 11_000,
    },
  ];

  expect(getEntriesTouchingTimeframe(entries2, 40_000, 45_000)).toStrictEqual([
    entries2[0],
  ]);
});

const at = (hour: number, minute = 0, day = 10) =>
  new Date(2026, 5, day, hour, minute).getTime();
const track = (start: number, end?: number, deleted?: true): TaskEntry => ({
  id: String(start),
  label: "test",
  start,
  end,
  deleted,
});

test.each<[string, TaskEntry[], [number, number]]>([
  ["nothing yet", [], [at(11), at(12)]],
  ["only yesterday", [track(at(9, 0, 9), at(17, 0, 9))], [at(11), at(12)]],
  ["since the last one", [track(at(9), at(10))], [at(10), at(12)]],
  [
    "before the running one",
    [track(at(8), at(9)), track(at(10))],
    [at(9), at(10)],
  ],
  [
    "a gap further back",
    [track(at(8), at(9)), track(at(10), at(11)), track(at(11))],
    [at(9), at(10)],
  ],
  ["no gap", [track(at(9), at(10)), track(at(10))], [at(8), at(9)]],
  [
    "one inside another",
    [track(at(8), at(12)), track(at(9), at(10)), track(at(6), at(7))],
    [at(7), at(8)],
  ],
  [
    "a deleted one does not count",
    [track(at(9), at(10)), track(at(10), at(11), true)],
    [at(10), at(12)],
  ],
  [
    "one that is still to come does not count",
    [track(at(9), at(10)), track(at(14), at(15))],
    [at(10), at(12)],
  ],
])("lastFreeTime: %s", (_, entries, [start, end]) => {
  expect(lastFreeTime(entries, at(12))).toEqual({ start, end });
});
