import { expect, test } from "vitest";
import { parts, periodOf } from "../../core";
import { describeHours, describeMost } from "./period";

const HOUR = 3_600_000;
const day = new Date(2026, 11, 23).getTime();

test("the usual hours leave out a short late evening", () => {
  const hours = Array<number>(24).fill(0);
  for (let i = 9; i < 17; i++) hours[i] = 4 * HOUR;
  hours[23] = HOUR / 2;
  expect(describeHours(hours)).toBe("9:00 to 17:00");
  hours[23] = HOUR;
  expect(describeHours(hours)).toBe("9:00 to 24:00");
  expect(describeHours(Array<number>(24).fill(0))).toBe("");
});

test("the part of a period with the most time", () => {
  const most = (unit: "week" | "year", of: "day" | "month", at: number) => {
    const bars = parts(periodOf(unit, day), of);
    return describeMost(
      bars,
      bars.map((_, i) => (i === at ? 2 : 1)),
      of,
    );
  };
  expect(most("week", "day", 2)).toBe("most on Wednesday");
  expect(most("year", "month", 0)).toBe("most in January 2026");
});
