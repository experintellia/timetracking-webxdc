import { describe, expect, test } from "vitest";
import { settings, SyncCore } from "../core";
import { byteLength, type Message } from "../format";
import { DAY, deliver, device, HOUR, idOf, MINUTE, T0, view } from "./helpers";

const ID = "e:x";
const edit = (core: SyncCore, value: number, now: number) =>
  core.edit([{ key: ID + value, fields: { value } }], now);
const give = (core: SyncCore, messages: Message[], now: number) =>
  messages.forEach((m) => core.receive(JSON.parse(JSON.stringify(m)), now));

/** Calls repair every five minutes and collects what is sent. */
function open(core: SyncCore, from: number, duration: number) {
  const out: Message[] = [];
  for (let t = from; t <= from + duration; t += 5 * MINUTE)
    out.push(...core.repair(t));
  return out;
}

describe("lost updates", () => {
  test("the next update repairs a few lost ones without a request", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    let last: Message[] = [];
    for (let i = 0; i <= settings.repeat; i++) last = edit(a, i, T0 + i);
    give(b, last, T0 + 10);
    expect(b.missing()).toEqual({});
    expect(b.keys()).toHaveLength(settings.repeat + 1);
  });

  test("a device asks for exactly what is missing and gets only that", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    for (let i = 1; i <= 100; i++) {
      const m = edit(a, i, T0 + i);
      if (i < 40 || i > 60) give(b, m, T0 + i);
    }
    // the update after the loss repeated some of them
    const missing: [number, number][] = [[40, 60 - settings.repeat + 0]];
    missing[0]![1] = 61 - settings.repeat - 1;
    expect(b.missing()).toEqual({ a: missing });
    // it waits first, because updates often just arrive late
    expect(b.repair(T0 + settings.askAfter)).toEqual([]);
    const [request] = b.repair(T0 + settings.askAfter + MINUTE);
    expect(request?.ask).toEqual({ a: missing });
    give(a, [request!], T0 + 20 * MINUTE);
    const answers = open(a, T0 + 20 * MINUTE, HOUR);
    expect(answers).toHaveLength(1);
    expect(answers[0]!.c.map((c) => c.n)).toEqual(
      Array.from({ length: 21 - settings.repeat }, (_, i) => 40 + i),
    );
    give(b, answers, T0 + HOUR);
    expect(b.missing()).toEqual({});
    expect(open(b, T0 + HOUR, 10 * DAY)).toEqual([]);
  });

  test("an update that is only late causes no request", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    const messages = Array.from({ length: 20 }, (_, i) => edit(a, i, T0 + i));
    give(b, messages[19]!, T0 + MINUTE);
    expect(open(b, T0 + MINUTE, 5 * MINUTE)).toEqual([]);
    give(b, messages.flat(), T0 + 8 * MINUTE);
    expect(open(b, T0 + 8 * MINUTE, DAY)).toEqual([]);
  });

  test("a third device answers when the author never comes back", () => {
    const [a, b, c] = ["a", "b", "c"].map((id) => new SyncCore(id)) as [
      SyncCore,
      SyncCore,
      SyncCore,
    ];
    for (let i = 0; i < 20; i++) {
      const m = edit(a, i, T0 + i);
      give(c, m, T0 + i);
      if (i === 0 || i === 19) give(b, m, T0 + i);
    }
    const requests = open(b, T0 + MINUTE, 15 * MINUTE);
    expect(requests).toHaveLength(1);
    give(c, requests, T0 + 20 * MINUTE);
    give(b, open(c, T0 + 20 * MINUTE, HOUR), T0 + 2 * HOUR);
    expect(b.missing()).toEqual({});
  });

  test("a device stays quiet once somebody else answered", () => {
    const cores = ["a", "c", "d", "e"].map((id) => new SyncCore(id));
    const b = new SyncCore("b");
    for (let i = 0; i < 20; i++) {
      const m = edit(cores[0]!, i, T0 + i);
      for (const c of cores.slice(1)) give(c, m, T0 + i);
      if (i === 0 || i === 19) give(b, m, T0 + i);
    }
    const request = open(b, T0 + MINUTE, 15 * MINUTE);
    for (const c of cores) give(c, request, T0 + 16 * MINUTE);
    let answers = 0;
    for (let t = T0 + 16 * MINUTE; t < T0 + DAY; t += MINUTE)
      for (const c of cores) {
        const sent = c.repair(t);
        answers += sent.length;
        for (const other of cores) if (other !== c) give(other, sent, t);
      }
    expect(answers).toBe(1);
  });

  test("requests for something nobody has get rare", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    for (let i = 0; i < 20; i++) {
      const m = edit(a, i, T0 + i);
      if (i === 0 || i === 19) give(b, m, T0 + i);
    }
    expect(open(b, T0, 60 * DAY)).toHaveLength(13);
    expect(open(b, T0 + 60 * DAY, 300 * DAY)).toHaveLength(2);
    // another gap is asked for again
    for (let i = 20; i < 40; i++) {
      const m = edit(a, i, T0 + 361 * DAY);
      if (i === 39) give(b, m, T0 + 361 * DAY);
    }
    expect(open(b, T0 + 361 * DAY, 60 * DAY).length).toBeGreaterThan(0);
  });

  test("the last update is lost: it is sent again once the others write", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    give(b, edit(a, 1, T0), T0);
    edit(a, 2, T0 + MINUTE); // lost
    expect(open(b, T0, DAY)).toEqual([]);
    give(a, edit(b, 3, T0 + DAY), T0 + DAY);
    const again = open(a, T0 + DAY, HOUR);
    expect(again).toHaveLength(1);
    give(b, again, T0 + DAY + HOUR);
    expect(b.get(ID + 2).value).toBe(2);
  });

  test("two updates that cross on the way are not sent again", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    const x = edit(a, 1, T0);
    const y = edit(b, 2, T0 + 5 * MINUTE);
    give(a, y, T0 + 6 * MINUTE);
    give(b, x, T0 + 6 * MINUTE);
    expect(open(a, T0 + 6 * MINUTE, 10 * DAY)).toEqual([]);
    expect(open(b, T0 + 6 * MINUTE, 10 * DAY)).toEqual([]);
  });

  test("restarting does not repeat requests or answers", () => {
    const a = new SyncCore("a");
    const b = new SyncCore("b");
    const stored: Message[] = [];
    for (let i = 0; i < 20; i++) {
      const m = edit(a, i, T0 + i);
      stored.push(...m);
      if (i === 0 || i === 19) give(b, m, T0 + i);
    }
    const request = open(b, T0, 15 * MINUTE);
    give(a, request, T0 + 15 * MINUTE);
    const answer = open(a, T0 + 15 * MINUTE, 30 * MINUTE);
    expect(answer).toHaveLength(1);
    const restarted = new SyncCore("a");
    give(restarted, [...stored, ...request, ...answer], T0 + HOUR);
    expect(open(restarted, T0 + HOUR, 5 * MINUTE)).toEqual([]);
  });
});

describe("joining a chat later", () => {
  const history = () => {
    const a = new SyncCore("a");
    for (let i = 1; i <= 300; i++) edit(a, i, T0 - 30 * DAY + i * HOUR);
    return a;
  };

  test("a new device does not pull in the whole history", () => {
    const a = history();
    const b = new SyncCore("new");
    give(b, edit(a, 301, T0), T0);
    let sent = 0;
    for (let t = T0; t < T0 + 5 * DAY; t += 5 * MINUTE) {
      const request = b.repair(t);
      give(a, request, t);
      const answer = a.repair(t);
      give(b, answer, t);
      sent += answer.flatMap((m) => m.c).length;
    }
    expect(sent).toBe(0);
    expect(b.keys()).toHaveLength(settings.repeat + 1);
    // its gap is settled, and it still notices new ones
    expect(b.missing()).toEqual({});
    for (let i = 302; i < 320; i++) edit(a, i, T0 + 6 * DAY);
    give(b, edit(a, 320, T0 + 6 * DAY), T0 + 6 * DAY);
    expect(b.missing()).toEqual({ a: [[302, 319 - settings.repeat]] });
  });

  test("nobody sends it the history unasked either", () => {
    const a = history();
    const b = new SyncCore("new");
    give(a, edit(b, 1000, T0), T0);
    expect(open(a, T0, 10 * DAY).flatMap((m) => m.c)).toEqual([]);
  });

  test("if the messenger resends the history, it is complete, in any order", () => {
    const a = new SyncCore("a");
    const all = Array.from({ length: 300 }, (_, i) =>
      edit(a, i, T0 - 30 * DAY + i * HOUR),
    ).flat();
    const b = new SyncCore("new");
    const newest = edit(a, 1000, T0);
    give(b, newest, T0);
    const request = open(b, T0, 15 * MINUTE);
    give(a, request, T0 + 15 * MINUTE);
    give(b, open(a, T0 + 15 * MINUTE, HOUR), T0 + HOUR);
    expect(b.missing()).toEqual({});
    // some of the resent updates get lost: now it knows it should have them
    give(b, all.filter((_, i) => i < 100 || i > 150).reverse(), T0 + 2 * HOUR);
    expect(b.missing()).toEqual({ a: [[101, 151 - settings.repeat]] });
    const again = open(b, T0 + 2 * HOUR, HOUR);
    give(a, again, T0 + 3 * HOUR);
    give(b, open(a, T0 + 3 * HOUR, HOUR), T0 + 4 * HOUR);
    expect(b.missing()).toEqual({});
    expect(b.keys()).toHaveLength(301);
  });
});

describe("installations with the same ID", () => {
  test("nothing is lost, and the clash is noticed", () => {
    const a = device("same");
    const b = device("same");
    const x = a.start("on a", T0);
    const y = b.start("on b", T0 + 1);
    deliver(a, y);
    deliver(b, x);
    expect(a.core.clash && b.core.clash).toBe(true);
    expect(a.entries()).toHaveLength(2);
    expect(view(a)).toBe(view(b));
    // whoever answers a request sends both
    const c = device("c");
    a.core.setDevice("new ID");
    expect(a.core.clash).toBe(false);
    const later = a.start("later", T0 + 2);
    expect(later[0]!.from).toBe("new ID");
    deliver(c, later);
    expect(view(c)).toBe(view(a));
  });
});

describe("size limit", () => {
  test("a large answer is split into updates that fit", () => {
    const limit = 5000;
    const a = new SyncCore("a", limit);
    const b = new SyncCore("b", limit);
    give(b, edit(a, 0, T0), T0);
    for (let i = 1; i < 200; i++) edit(a, i, T0 + i);
    give(b, edit(a, 200, T0 + 200), T0 + 200);
    give(a, open(b, T0, 15 * MINUTE), T0 + 15 * MINUTE);
    const answers = open(a, T0 + 15 * MINUTE, HOUR);
    expect(answers.length).toBeGreaterThan(1);
    for (const m of answers)
      expect(byteLength({ payload: m })).toBeLessThanOrEqual(limit);
    give(b, answers, T0 + 2 * HOUR);
    expect(b.missing()).toEqual({});
  });
});

describe("updates that make no sense", () => {
  const good = () => ({
    ...new SyncCore("a").edit([{ key: ID, fields: { value: 1 } }], T0)[0]!,
    // so that a skipped change does not count as missing
    have: {},
  });
  const bad: [string, unknown][] = [
    ["nothing", null],
    ["a number", 5],
    ["a list", []],
    ["an empty object", {}],
    ["no changes", { ...good(), c: undefined }],
    ["no sender", { ...good(), from: undefined }],
    ["no time", { ...good(), t: "now" }],
    ["broken change", { ...good(), c: [null, 1, {}, { d: "a" }] }],
    ["negative number", { ...good(), c: [{ ...good().c[0], n: -1 }] }],
    ["nested value", { ...good(), c: [{ ...good().c[0], f: { value: {} } }] }],
    [
      "odd extras",
      { ...good(), c: [], have: 5, seen: [], ask: 1, re: 2, skip: 3, to: 4 },
    ],
    [
      "odd ranges",
      {
        ...good(),
        c: [],
        ask: { a: [[3, 1], "x", [1]] },
        skip: { before: 1, upto: null },
      },
    ],
  ];
  test.each(bad)("%s is skipped", (_, message) => {
    const core = new SyncCore("b");
    core.receive(message, T0);
    expect(core.keys()).toEqual([]);
    expect(open(core, T0, DAY)).toEqual([]);
    give(core, [good()], T0);
    expect(core.get(ID).value).toBe(1);
  });

  test("good changes next to a broken one are kept", () => {
    const core = new SyncCore("b");
    core.receive({ ...good(), c: [null, ...good().c] }, T0);
    expect(core.get(ID).value).toBe(1);
  });

  test("a newer format is noticed", () => {
    const core = new SyncCore("b");
    core.receive({ ...good(), v: 3 }, T0);
    expect(core.newerVersionSeen).toBe(true);
    expect(core.keys()).toEqual([]);
  });

  test("special names are ordinary data", () => {
    const core = new SyncCore("a");
    const fields = JSON.parse('{"__proto__": 1, "constructor": 2}');
    const b = new SyncCore("b");
    give(b, core.edit([{ key: "__proto__", fields }], T0), T0);
    expect(b.get("__proto__").constructor).toBe(2);
    expect(({} as Record<string, unknown>)[0]).toBeUndefined();
  });

  test("an absurd number does not hang the app", () => {
    const core = new SyncCore("b");
    core.receive(
      { ...good(), c: [], have: { a: Number.MAX_SAFE_INTEGER } },
      T0,
    );
    expect(open(core, T0, 60 * DAY)).toHaveLength(13);
  });

  test("an unknown field from a newer version survives", () => {
    const a = device("a");
    const start = a.start("task", T0);
    const id = idOf(start);
    a.core.edit([{ key: "e:" + id, fields: { colour: "red" } }], T0 + 1);
    a.change(id, { label: "renamed" }, T0 + 2);
    expect(a.core.get("e:" + id).colour).toBe("red");
  });
});
