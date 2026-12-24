import { afterEach, describe, expect, test } from "vitest";
import {
  addWeeks,
  clockTime,
  countOnce,
  dayOf,
  overlaps,
  perDay,
  weekOf,
  within,
  type Span,
} from "../time";
import { HOUR, random } from "./helpers";

const span = (id: string, start: number, end: number): Span => ({
  id,
  start,
  end,
});
const sums = (entries: Span[]) => {
  const out: Record<string, number> = {};
  for (const e of entries) out[e.id] = 0;
  for (const p of countOnce(entries)) out[p.id]! += p.end - p.start;
  return out;
};

describe("shared time counts once", () => {
  test.each<[string, Span[], Record<string, number>]>([
    ["no overlap", [span("a", 0, 2), span("b", 2, 3)], { a: 2, b: 1 }],
    [
      "the one that started last gets it",
      [span("a", 0, 2), span("b", 1, 3)],
      { a: 1, b: 2 },
    ],
    [
      "the outer one keeps the rest",
      [span("a", 0, 9), span("b", 2, 3)],
      { a: 8, b: 1 },
    ],
    [
      "nested twice",
      [span("a", 0, 9), span("b", 2, 6), span("c", 3, 4)],
      { a: 5, b: 3, c: 1 },
    ],
    [
      "several inside",
      [span("a", 0, 9), span("b", 1, 2), span("c", 3, 4)],
      { a: 7, b: 1, c: 1 },
    ],
    [
      "same start: the shorter one gets it",
      [span("a", 0, 2), span("b", 0, 5)],
      { a: 2, b: 3 },
    ],
    [
      "identical: only one counts",
      [span("a", 0, 2), span("b", 0, 2)],
      { a: 0, b: 2 },
    ],
    [
      "completely covered",
      [span("a", 0, 2), span("b", 0, 1), span("c", 1, 4)],
      { a: 0, b: 1, c: 3 },
    ],
    [
      "forgotten timer",
      [span("forgotten", 0, 20), span("b", 2, 5), span("c", 5, 8)],
      { forgotten: 14, b: 3, c: 3 },
    ],
    [
      "empty and backwards entries",
      [span("a", 2, 2), span("b", 5, 1)],
      { a: 0, b: 0 },
    ],
  ])("%s", (_, entries, expected) => {
    expect(sums(entries)).toEqual(expected);
    expect(sums([...entries].reverse())).toEqual(expected);
  });

  test("on random entries, every minute goes to the right one", () => {
    const r = random(1);
    for (let i = 0; i < 5000; i++) {
      const entries = Array.from({ length: 1 + r.below(7) }, (_, k) => {
        const start = r.below(30);
        return span(`e${k}`, start, start + r.below(15));
      });
      const minutes: Record<string, number> = {};
      for (const e of entries) minutes[e.id] = 0;
      for (let m = 0; m < 45; m++) {
        const winner = entries
          .filter((e) => e.start <= m && m < e.end)
          .sort(
            (a, b) =>
              b.start - a.start || a.end - b.end || (a.id < b.id ? 1 : -1),
          )[0];
        if (winner) minutes[winner.id]!++;
      }
      expect(sums(entries)).toEqual(minutes);
      // the pieces themselves never overlap
      expect(
        overlaps(countOnce(entries).map((p, k) => ({ ...p, id: `${k}` }))),
      ).toEqual([]);
    }
  });

  test("every overlap is listed with its length", () => {
    expect(
      overlaps([span("a", 0, 9), span("b", 2, 6), span("c", 5, 12)]),
    ).toEqual([
      { a: "a", b: "b", ms: 4 },
      { a: "a", b: "c", ms: 4 },
      { a: "b", b: "c", ms: 1 },
    ]);
    expect(overlaps([span("a", 0, 2), span("b", 2, 3)])).toEqual([]);
  });
});

describe("days", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    process.env.TZ = zone;
  });
  const inZone = (name: string) => {
    process.env.TZ = name;
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(name);
  };
  const perDayIn = (day: string, from: number, day2: string, to: number) =>
    Object.fromEntries(
      [
        ...perDay([span("a", clockTime(day, from, 0), clockTime(day2, to, 0))]),
      ].map(([d, ms]) => [d, ms / HOUR]),
    );

  test("an entry across midnight and New Year is split", () => {
    inZone("Europe/Berlin");
    expect(perDayIn("2026-12-31", 22, "2027-01-01", 3)).toEqual({
      "2026-12-31": 2,
      "2027-01-01": 3,
    });
    expect(perDayIn("2026-12-30", 23, "2027-01-01", 1)).toEqual({
      "2026-12-30": 1,
      "2026-12-31": 24,
      "2027-01-01": 1,
    });
  });

  test("the days when the clocks change have 23 and 25 hours", () => {
    inZone("Europe/Berlin");
    expect(perDayIn("2026-03-29", 0, "2026-03-30", 0)).toEqual({
      "2026-03-29": 23,
    });
    expect(perDayIn("2026-10-25", 0, "2026-10-26", 0)).toEqual({
      "2026-10-25": 25,
    });
    expect(perDayIn("2026-10-24", 22, "2026-10-25", 4)).toEqual({
      "2026-10-24": 2,
      "2026-10-25": 5,
    });
  });

  test("a zone where the clocks change at midnight", () => {
    inZone("America/Santiago");
    // 6 September 2026 starts at 1:00
    expect(perDayIn("2026-09-05", 22, "2026-09-06", 3)).toEqual({
      "2026-09-05": 2,
      "2026-09-06": 2,
    });
  });

  test("a clock time stays the same on a day when the clocks change (issue 61)", () => {
    inZone("Europe/Berlin");
    for (const day of ["2024-10-27", "2024-03-31", "2024-06-01"]) {
      const d = new Date(clockTime(day, 14, 30));
      expect([d.getHours(), d.getMinutes()]).toEqual([14, 30]);
      expect(dayOf(d.getTime())).toBe(day);
    }
  });

  test("days, weeks and ranges add up to the same total", () => {
    inZone("Europe/Berlin");
    const r = random(2);
    const entries = Array.from({ length: 400 }, (_, i) => {
      const start = clockTime("2026-01-01", 0, 0) + r.next() * 365 * 24 * HOUR;
      return span(`e${i}`, start, start + r.next() * 30 * HOUR);
    });
    const pieces = countOnce(entries);
    const total = pieces.reduce((sum, p) => sum + p.end - p.start, 0);
    const days = [...perDay(pieces).values()].reduce((a, b) => a + b, 0);
    expect(days).toBeCloseTo(total, 0);
    const middle = clockTime("2026-07-01", 0, 0);
    const halves = [
      ...within(pieces, -Infinity, middle),
      ...within(pieces, middle, Infinity),
    ].reduce((sum, p) => sum + p.end - p.start, 0);
    expect(halves).toBeCloseTo(total, 0);
  });
});

describe("weeks", () => {
  test.each([
    ["2026-12-24", 2026, 52],
    ["2026-12-31", 2026, 53],
    ["2027-01-03", 2026, 53],
    ["2027-01-04", 2027, 1],
    ["2025-12-29", 2026, 1],
    ["2024-12-30", 2025, 1],
    ["2021-01-03", 2020, 53],
  ])("%s is in week %i-%i", (day, year, week) => {
    expect(weekOf(day)).toEqual({ year, week });
  });

  test("the week before the first week of a year (issue 76)", () => {
    expect(weekOf(addWeeks("2027-01-04", -1))).toEqual({
      year: 2026,
      week: 53,
    });
    expect(weekOf(addWeeks("2026-01-01", -1))).toEqual({
      year: 2025,
      week: 52,
    });
  });

  test("weeks have seven days and follow each other for 40 years", () => {
    let day = "2000-01-03";
    for (let i = 0; i < 40 * 52; i++) {
      const next = addWeeks(day, 1);
      const [a, b] = [weekOf(day), weekOf(next)];
      const follows =
        (b.year === a.year && b.week === a.week + 1) ||
        (b.year === a.year + 1 && b.week === 1 && a.week >= 52);
      expect(follows, day).toBe(true);
      day = next;
    }
  });
});
