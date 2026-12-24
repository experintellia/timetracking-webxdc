import { describe, expect, test } from "vitest";
import type { Message } from "../format";
import type { Tracker } from "../tracker";
import {
  DAY,
  deliver,
  device,
  HOUR,
  idOf,
  MINUTE,
  orders,
  T0,
  view,
} from "./helpers";

/**
 * Delivers the updates in every possible order to a new device, also with each
 * one arriving twice, and checks the result every time.
 */
function inEveryOrder(messages: Message[], check: (t: Tracker) => void) {
  const results = new Set<string>();
  // repeats would hide what a lost or late update does
  const bare = messages.map((m) => ({
    ...m,
    c: m.c.filter((c) => c.d === m.from && c.t === m.t),
  }));
  for (const set of [messages, bare])
    for (const order of orders(set))
      for (const list of [order, order.flatMap((m) => [m, m])]) {
        const t = device("reader");
        deliver(t, list);
        check(t);
        results.add(view(t));
      }
  expect(results.size).toBe(1);
}

describe("one device", () => {
  test("start, stop, correct the end", () => {
    const a = device("a");
    const start = a.start("task", T0);
    const id = idOf(start);
    const all = [
      start,
      a.stop(id, T0 + HOUR, T0 + HOUR),
      a.change(id, { end: T0 + 2 * HOUR }, T0 + 3 * HOUR),
    ].flat();
    inEveryOrder(all, (t) => expect(t.entry(id)?.end).toBe(T0 + 2 * HOUR));
  });

  test("rename twice", () => {
    const a = device("a");
    const start = a.start("one", T0);
    const id = idOf(start);
    const all = [
      start,
      a.change(id, { label: "two" }, T0 + 1),
      a.change(id, { label: "three" }, T0 + 2),
    ].flat();
    inEveryOrder(all, (t) => expect(t.entry(id)?.label).toBe("three"));
  });

  test("two edits within the same millisecond: the second one wins", () => {
    const a = device("a");
    const start = a.start("one", T0);
    const id = idOf(start);
    const all = [
      start,
      a.change(id, { label: "two" }, T0),
      a.change(id, { label: "a three" }, T0),
    ].flat();
    inEveryOrder(all, (t) => expect(t.entry(id)?.label).toBe("a three"));
  });

  test("delete, restore, delete again", () => {
    const a = device("a");
    const start = a.start("task", T0);
    const id = idOf(start);
    const all = [
      start,
      a.delete(id, T0 + 1),
      a.restore(id, T0 + 2),
      a.delete(id, T0 + 3),
    ].flat();
    inEveryOrder(all, (t) => expect(t.entry(id)?.deleted).toBe(true));
    inEveryOrder(all.slice(0, 3), (t) =>
      expect(t.entry(id)?.deleted).toBe(false),
    );
  });

  test("let an ended entry run again", () => {
    const a = device("a");
    const start = a.start("task", T0);
    const id = idOf(start);
    const all = [
      start,
      a.stop(id, T0 + HOUR, T0 + HOUR),
      a.change(id, { end: null }, T0 + 2 * HOUR),
    ].flat();
    inEveryOrder(all, (t) => {
      expect(t.entry(id)).toBeDefined();
      expect(t.entry(id)?.end).toBeUndefined();
    });
  });

  test("the stop of the old task and the start of the new one travel together", () => {
    const a = device("a");
    const first = a.start("one", T0);
    const second = a.start("two", T0 + HOUR);
    expect(second).toHaveLength(1);
    inEveryOrder([...first, ...second], (t) => {
      expect(t.entry(idOf(first))?.end).toBe(T0 + HOUR);
      expect(t.running("me", T0 + 2 * HOUR)?.label).toBe("two");
      expect(t.issues("me", T0 + 2 * HOUR)).toEqual([]);
    });
  });

  test("several stops arrive late and mixed up: nothing looks forgotten", () => {
    const a = device("a");
    const all: Message[] = [];
    for (let i = 0; i < 4; i++)
      all.push(...a.start(`task ${i}`, T0 + i * HOUR));
    const last = a.running("me", T0 + 4 * HOUR);
    all.push(...a.stop(last!.id, T0 + 4 * HOUR, T0 + 4 * HOUR));
    inEveryOrder(all, (t) => {
      expect(t.entries()).toHaveLength(4);
      expect(t.entries().every((e) => e.end !== undefined)).toBe(true);
      expect(t.issues("me", T0 + 5 * HOUR)).toEqual([]);
    });
  });

  test("a stop or an edit before its start shows nothing yet", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0);
    const id = idOf(start);
    const stop = a.stop(id, T0 + HOUR, T0 + HOUR);
    stop[0]!.c = stop[0]!.c.filter((c) => "end" in c.f);
    deliver(b, stop);
    expect(b.entries()).toEqual([]);
    deliver(b, start);
    expect(b.entry(id)?.end).toBe(T0 + HOUR);
  });

  test("a task needs a name", () => {
    const a = device("a");
    expect(() => a.start("", T0)).toThrow();
    const id = idOf(a.start("task", T0));
    expect(() => a.change(id, { label: "" }, T0)).toThrow();
  });
});

describe("two devices of one person", () => {
  test("both end the same entry while offline: the later edit wins", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0);
    const id = idOf(start);
    deliver(b, start);
    const fromA = a.stop(id, T0 + HOUR, T0 + HOUR);
    const fromB = b.stop(id, T0 + 2 * HOUR, T0 + 2 * HOUR);
    inEveryOrder([...start, ...fromA, ...fromB], (t) =>
      expect(t.entry(id)?.end).toBe(T0 + 2 * HOUR),
    );
  });

  test("they edit different fields: both edits stay", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0);
    const id = idOf(start);
    deliver(b, start);
    const fromA = a.change(id, { label: "renamed" }, T0 + 2);
    const fromB = b.change(id, { end: T0 + HOUR }, T0 + 1);
    inEveryOrder([...start, ...fromA, ...fromB], (t) =>
      expect(t.entry(id)).toMatchObject({ label: "renamed", end: T0 + HOUR }),
    );
  });

  test("edits with the same time stamp: every device picks the same one", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0);
    const id = idOf(start);
    deliver(b, start);
    const fromA = a.change(id, { label: "x" }, T0 + 1);
    const fromB = b.change(id, { label: "y" }, T0 + 1);
    inEveryOrder([...start, ...fromA, ...fromB], () => {});
  });

  test("a deleted entry stays deleted despite a later edit, until restored", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0);
    const id = idOf(start);
    deliver(b, start);
    const fromA = a.delete(id, T0 + 1);
    const fromB = b.change(id, { label: "edited" }, T0 + HOUR);
    const all = [...start, ...fromA, ...fromB];
    inEveryOrder(all, (t) => expect(t.entry(id)?.deleted).toBe(true));
    deliver(b, fromA);
    const restored = b.restore(id, T0 + 2 * HOUR);
    inEveryOrder([...all, ...restored], (t) =>
      expect(t.entry(id)).toMatchObject({ deleted: false, label: "edited" }),
    );
  });

  test("a timer the device had not heard of stays open and is reported", () => {
    const a = device("a");
    const b = device("b");
    const first = a.start("on a", T0);
    const second = b.start("on b", T0 + HOUR);
    const id = idOf(first);
    const now = T0 + 2 * HOUR;
    inEveryOrder([...first, ...second], (t) => {
      expect(t.entry(id)?.end).toBeUndefined();
      expect(t.running("me", now)?.label).toBe("on b");
      expect(t.issues("me", now)).toEqual([{ kind: "never-stopped", id }]);
      // it does not count until its end is set
      expect(t.spans("me", now).map((s) => s.id)).toEqual([idOf(second)]);
    });
    const stop = a.stop(id, T0 + 30 * MINUTE, now);
    inEveryOrder([...first, ...second, ...stop], (t) =>
      expect(t.issues("me", now)).toEqual([]),
    );
  });

  test("starting a task does not stop a timer that was forgotten long ago", () => {
    const a = device("a");
    const b = device("b");
    const first = a.start("forgotten", T0);
    const second = b.start("done", T0 + HOUR);
    const stop = b.stop(idOf(second), T0 + 2 * HOUR, T0 + 2 * HOUR);
    deliver(a, [...second, ...stop]);
    a.start("next day", T0 + DAY);
    // stopping it now would count a whole day of work
    expect(a.entry(idOf(first))?.end).toBeUndefined();
  });

  test("both start a task while offline: both stay, the overlap is reported", () => {
    const a = device("a");
    const b = device("b");
    const x = a.add(
      { label: "x", start: T0, end: T0 + 2 * HOUR, isBreak: false },
      T0 + 2 * HOUR,
    );
    const y = b.add(
      { label: "y", start: T0 + HOUR, end: T0 + 3 * HOUR, isBreak: false },
      T0 + 3 * HOUR,
    );
    inEveryOrder([...x, ...y], (t) => {
      expect(t.entries()).toHaveLength(2);
      expect(t.issues("me", T0 + 4 * HOUR)).toEqual([
        { kind: "overlap", a: idOf(x), b: idOf(y), ms: HOUR },
      ]);
    });
  });
});

describe("several people", () => {
  test("starting a task does not stop the task of someone else", () => {
    const a = device("a", "me");
    const b = device("b", "you");
    deliver(b, a.start("mine", T0));
    deliver(a, b.start("yours", T0 + HOUR));
    for (const t of [a, b]) {
      const now = T0 + 2 * HOUR;
      expect(t.running("me", now)?.label).toBe("mine");
      expect(t.running("you", now)?.label).toBe("yours");
      expect(t.issues("me", now)).toEqual([]);
      expect(t.issues("you", now)).toEqual([]);
    }
  });

  test("a link between accounts counts only when both confirm it", () => {
    const a = device("a", "phone");
    const b = device("b", "laptop");
    const c = device("c", "stranger");
    const start = a.start("on the phone", T0);
    for (const t of [b, c]) deliver(t, start);
    const claim = c.link("phone", T0 + 1);
    const request = a.link("laptop", T0 + 2);
    for (const t of [a, b, c]) deliver(t, [...claim, ...request]);
    expect(b.linkRequests()).toEqual(["phone"]);
    expect(a.linkRequests()).toEqual(["stranger"]);
    expect([...b.accountsOf("laptop")]).toEqual(["laptop"]);
    const confirm = b.link("phone", T0 + 3);
    for (const t of [a, c]) deliver(t, confirm);
    for (const t of [a, b, c]) {
      expect([...t.accountsOf("laptop")].sort()).toEqual(["laptop", "phone"]);
      expect([...t.accountsOf("stranger")]).toEqual(["stranger"]);
      expect(t.entriesOf("laptop")).toHaveLength(1);
    }
    // from now on, a task on one account stops the task on the other
    b.start("on the laptop", T0 + HOUR);
    expect(b.entry(idOf(start))?.end).toBe(T0 + HOUR);
    deliver(a, b.link("phone", T0 + 2 * HOUR, false));
    expect([...a.accountsOf("phone")]).toEqual(["phone"]);
  });
});

describe("clocks", () => {
  test("a wrong edit from a clock that runs a day ahead can be corrected at once", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0);
    const id = idOf(start);
    deliver(b, start);
    const wrong = b.change(id, { label: "wrong" }, T0 + DAY);
    deliver(a, wrong, T0 + MINUTE);
    const right = a.change(id, { label: "right" }, T0 + 2 * MINUTE);
    inEveryOrder([...start, ...wrong, ...right], (t) =>
      expect(t.entry(id)?.label).toBe("right"),
    );
  });

  test("a clock that is set back does not lose later edits", () => {
    const a = device("a");
    const start = a.start("one", T0 + DAY);
    const id = idOf(start);
    const edit = a.change(id, { label: "two" }, T0);
    inEveryOrder([...start, ...edit], (t) =>
      expect(t.entry(id)?.label).toBe("two"),
    );
  });

  test("a very long entry is reported once, not for everything inside it", () => {
    const a = device("a");
    const long = a.add(
      { label: "forgotten", start: T0, end: T0 + 13 * HOUR, isBreak: false },
      T0 + 13 * HOUR,
    );
    for (let i = 0; i < 5; i++)
      a.add(
        {
          label: `task ${i}`,
          start: T0 + (2 * i + 1) * HOUR,
          end: T0 + (2 * i + 2) * HOUR,
          isBreak: false,
        },
        T0 + 13 * HOUR,
      );
    expect(a.issues("me", T0 + 13 * HOUR)).toEqual([
      { kind: "very-long", id: idOf(long) },
    ]);
  });

  test("a timer that another device started ahead of this clock never ends before its start", () => {
    const a = device("a");
    const b = device("b");
    const start = a.start("task", T0 + 2 * MINUTE);
    deliver(b, start, T0);
    b.stop(idOf(start), T0, T0);
    expect(b.entry(idOf(start))?.end).toBe(T0 + 2 * MINUTE);
    expect(b.issues("me", T0)).toEqual([]);
  });

  test("odd times are reported and do not count", () => {
    const a = device("a");
    const backwards = a.add(
      { label: "x", start: T0, end: T0 - HOUR, isBreak: false },
      T0,
    );
    const future = a.add(
      {
        label: "y",
        start: T0 + DAY,
        end: T0 + DAY + HOUR,
        isBreak: false,
      },
      T0,
    );
    expect(a.issues("me", T0)).toEqual([
      { kind: "ends-before-start", id: idOf(backwards) },
      { kind: "in-the-future", id: idOf(future) },
    ]);
    expect(a.spans("me", T0).map((s) => s.id)).toEqual([idOf(future)]);
  });
});

describe("the chat title", () => {
  test("set twice: the later one wins", () => {
    const a = device("a");
    inEveryOrder(
      [...a.setTitle("one", T0), ...a.setTitle("two", T0 + 1)],
      (t) => expect(t.title()).toBe("two"),
    );
  });
});

test("a break added while the timer runs interrupts it", () => {
  const a = device("a");
  const b = device("b");
  const sent = a.start("work", T0);
  const now = T0 + 5 * HOUR;
  sent.push(
    ...a.add(
      {
        label: "lunch",
        start: T0 + 3 * HOUR,
        end: T0 + 4 * HOUR,
        isBreak: true,
      },
      now,
    ),
  );
  const parts = [
    { label: "work", start: T0, end: T0 + 3 * HOUR },
    { label: "lunch", start: T0 + 3 * HOUR, end: T0 + 4 * HOUR, isBreak: true },
    { label: "work", start: T0 + 4 * HOUR },
  ];
  expect(a.entries()).toMatchObject(parts);
  expect(a.running("me", now)?.start).toBe(T0 + 4 * HOUR);
  expect(a.issues("me", now)).toEqual([]);
  deliver(b, sent.reverse());
  expect(view(b)).toBe(view(a));

  // something from before the timer leaves it alone
  a.add(
    { label: "early", start: T0 - 2 * HOUR, end: T0 - HOUR, isBreak: false },
    now,
  );
  expect(a.running("me", now)?.start).toBe(T0 + 4 * HOUR);
});

test("a forgotten timer is not continued by adding an entry", () => {
  const a = device("a");
  a.start("forgotten", T0);
  const now = T0 + DAY;
  a.add(
    {
      label: "today",
      start: now - 2 * HOUR,
      end: now - HOUR,
      isBreak: false,
    },
    now,
  );
  expect(a.entries()).toHaveLength(2);
  expect(a.issues("me", now)).toMatchObject([{ kind: "never-stopped" }]);
});
