import { expect, test } from "vitest";
import { deliver, device, HOUR, idOf, MINUTE, T0 } from "./helpers";

test("people are listed once, with their name and linked accounts", () => {
  const me = device("a", "me");
  const work = device("b", "work");
  const dana = device("c", "dana");
  const all = [
    ...me.start("mine", T0),
    ...work.start("at work", T0 + 1),
    ...dana.start("hers", T0 + 2),
    ...dana.introduce("Dana", T0),
  ];
  for (const t of [me, work, dana]) deliver(t, all);
  expect(me.people()).toEqual([
    { id: "me", name: "me", accounts: ["me"] },
    { id: "work", name: "work", accounts: ["work"] },
    { id: "dana", name: "Dana", accounts: ["dana"] },
  ]);

  deliver(work, me.link("work", T0 + MINUTE));
  deliver(me, work.link("me", T0 + MINUTE));
  expect(me.people().map((p) => p.accounts)).toEqual([
    ["me", "work"],
    ["dana"],
  ]);
  expect(work.people()[0]?.id).toBe("work");
});

test("a name is only sent when it is new", () => {
  const t = device("a");
  expect(t.introduce("Sam", T0)).toHaveLength(1);
  expect(t.introduce("Sam", T0 + 1)).toEqual([]);
  expect(t.introduce("", T0 + 2)).toEqual([]);
  expect(t.introduce("Samuel", T0 + 3)).toHaveLength(1);
  expect(t.nameOf("me")).toBe("Samuel");
});

test("the history of an entry has the edits of all devices in order", () => {
  const a = device("a");
  const b = device("b");
  const start = a.start("task", T0);
  const id = idOf(start);
  deliver(b, start);
  const rename = b.change(id, { label: "renamed" }, T0 + MINUTE);
  const stop = a.stop(id, T0 + HOUR, T0 + HOUR);
  deliver(a, [...rename, ...rename]);
  deliver(b, stop);
  const seen = [
    { time: T0, fields: { label: "task", start: T0, owner: "me" } },
    { time: T0 + MINUTE, fields: { label: "renamed" } },
    { time: T0 + HOUR, fields: { end: T0 + HOUR } },
  ];
  expect(a.history(id)).toEqual(seen);
  expect(b.history(id)).toEqual(seen);
});
