import { expect, test } from "vitest";
import { formatDuration, formatTimer, quickDurations } from "./util";

const MINUTE = 60_000;

test("durations", () => {
  expect(formatDuration(59_999)).toBe("59 s");
  expect(formatDuration(65 * MINUTE)).toBe("1 h 05 min");
  expect(formatTimer(0)).toBe("0:00:00");
  expect(formatTimer(65 * MINUTE + 9_999)).toBe("1:05:09");
  expect(formatTimer(100 * 60 * MINUTE)).toBe("100:00:00");
  // the clock of the device can be behind the one that started the timer
  expect(formatTimer(-5_000)).toBe("0:00:00");
});

test("the suggested durations are shorter than the timer", () => {
  const minutes = (ms: number) => quickDurations(ms).map((d) => d / MINUTE);
  expect(minutes(2 * MINUTE)).toEqual([]);
  expect(minutes(5 * MINUTE)).toEqual([3]);
  expect(minutes(73 * MINUTE)).toEqual([15, 30, 60]);
  expect(minutes(14 * 60 * MINUTE)).toEqual([60, 120, 240]);
});
