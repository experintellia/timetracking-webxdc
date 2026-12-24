import { afterEach, beforeEach, expect, test } from "vitest";
import { clockTime, workDayOf } from "../time";
import { deliver, device, HOUR, MINUTE, view } from "./helpers";

const zone = process.env.TZ;
beforeEach(() => {
  process.env.TZ = "Europe/Berlin";
});
afterEach(() => {
  process.env.TZ = zone;
});
const at = (hours: number, minutes = 0, day = "2026-12-24") =>
  clockTime(day, hours, minutes);

test("time is named from the start of the day and then from the last end", () => {
  const t = device("a");
  expect(t.unnamedSince(at(9))).toBeUndefined();
  t.startDay(at(9), at(9));
  expect(t.unnamedSince(at(10))).toBe(at(9));
  t.nameTime("mail", at(9), at(10));
  t.nameTime("**lunch", at(10), at(11));
  expect(t.unnamedSince(at(12))).toBe(at(11));
  expect(t.entries().map((e) => [e.label, e.start, e.end, e.isBreak])).toEqual([
    ["mail", at(9), at(10), false],
    ["lunch", at(10), at(11), true],
  ]);
});

test("time can be left without a name", () => {
  const t = device("a");
  t.startDay(at(9), at(9));
  t.nameTime("mail", at(9), at(10));
  t.startDay(at(13), at(13));
  expect(t.unnamedSince(at(14))).toBe(at(13));
  // a start before the last end does not go back over named time
  t.startDay(at(8), at(14));
  expect(t.unnamedSince(at(14))).toBe(at(10));
});

test("unnamed time does not run overnight, but works past midnight", () => {
  const t = device("a");
  t.startDay(at(22), at(22));
  expect(t.unnamedSince(at(1, 30, "2026-12-25"))).toBe(at(22));
  t.nameTime("late", at(22), at(1, 30, "2026-12-25"));
  expect(t.unnamedSince(at(3, 59, "2026-12-25"))).toBe(at(1, 30, "2026-12-25"));
  expect(t.unnamedSince(at(4, 0, "2026-12-25"))).toBeUndefined();
});

test("the working day begins at four, also when the clocks change", () => {
  expect(workDayOf(at(5, 0, "2026-03-29"))).toBe(at(4, 0, "2026-03-29"));
  expect(workDayOf(at(3, 30, "2026-10-25"))).toBe(at(4, 0, "2026-10-24"));
  expect(workDayOf(at(2, 0, "2027-01-01"))).toBe(at(4, 0, "2026-12-31"));
});

test("there is nothing to name while a timer runs or right after naming", () => {
  const t = device("a");
  t.startDay(at(9), at(9));
  const [start] = t.start("timer", at(10));
  expect(t.unnamedSince(at(11))).toBeUndefined();
  t.stop(start!.c[0]!.k.slice(2), at(11), at(11));
  expect(t.unnamedSince(at(12))).toBe(at(11));
  expect(() => t.nameTime("x", at(11), at(11))).toThrow("no time");
  expect(() => t.nameTime("", at(11), at(12))).toThrow("name");
});

test("devices share the day, other people do not", () => {
  const phone = device("a");
  const laptop = device("b");
  const dana = device("c", "dana");
  const sent = [
    ...phone.changeSetting("afterwards", true, at(8)),
    ...phone.startDay(at(9), at(9)),
  ];
  deliver(laptop, sent, at(9));
  deliver(dana, sent, at(9));
  expect(laptop.setting("afterwards")).toBe(true);
  expect(laptop.unnamedSince(at(10))).toBe(at(9));
  expect(dana.setting("afterwards")).toBeUndefined();
  expect(dana.unnamedSince(at(10))).toBeUndefined();
});

test("goals belong to a person and can be removed", () => {
  const t = device("a");
  const dana = device("b", "dana");
  t.setGoal("", 120, at(9));
  t.setGoal("website: hosting", 10, at(9));
  deliver(t, dana.setGoal("", 80, at(9)));
  expect([...t.goals("me")]).toEqual([
    ["", 120],
    ["website: hosting", 10],
  ]);
  expect([...t.goals("dana")]).toEqual([["", 80]]);
  t.setGoal("", 0, at(10));
  expect([...t.goals("me")]).toEqual([["website: hosting", 10]]);
});

test("two devices that name the same time offline show an overlap", () => {
  const [a, b] = [device("a"), device("b")];
  deliver(b, a.startDay(at(9), at(9)), at(9));
  const fromA = a.nameTime("one", at(9), at(10));
  const fromB = b.nameTime("two", at(9), at(10) + MINUTE);
  deliver(a, fromB);
  deliver(b, fromA);
  expect(view(a)).toBe(view(b));
  expect(a.issues("me", at(9) + 3 * HOUR).map((i) => i.kind)).toEqual([
    "overlap",
  ]);
});
