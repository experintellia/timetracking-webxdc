import { expect, test } from "vitest";
import { parts, periodOf } from "../../core";
import { describeHours, describeMost } from "./period";

const HOUR = 3_600_000;
const day = new Date(2026, 11, 23).getTime();

test("the usual hours leave out what is rare", () => {
  const hours = Array<number>(24).fill(0);
  expect(describeHours(hours)).toBe("");
  for (let i = 9; i < 17; i++) hours[i] = 4 * HOUR;
  // a timer that ran at night
  for (const i of [21, 22, 23, 0, 1]) hours[i] = HOUR;
  expect(describeHours(hours)).toBe("9:00 to 17:00");
  expect(describeHours(hours.map(() => 1))).toBe("0:00 to 20:00");
  expect(describeHours(hours.map((_, i) => (i === 23 ? 1 : 0)))).toBe(
    "23:00 to 24:00",
  );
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
