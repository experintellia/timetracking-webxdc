import { describe, expect, test } from "vitest";
import { byteLength } from "../format";
import { readBackups } from "../old-format";
import { deliver, device, HOUR, orders, random, T0, view } from "./helpers";

const YEAR = 365 * 24 * HOUR;
/** Entries as the old app writes them. */
const oldEntries = (count: number) =>
  Array.from({ length: count }, (_, i) => {
    const start = T0 - 2 * YEAR + i * HOUR;
    return {
      id: `someone@example.org:${start}`,
      label: ["desktop: fix bug", "core: sync tests", "lunch"][i % 3]!,
      start,
      end: start + HOUR / 2,
      duration: HOUR / 2,
      ...(i % 3 === 2 && { is_break: true }),
    };
  });
const backup = (content: unknown[], format_version = 1) =>
  JSON.stringify({ what: "timetracking Webxdc data", format_version, content });

describe("backups of the old app", () => {
  test("5,000 entries arrive on another device, whatever the order", () => {
    const { entries, broken } = readBackups([backup(oldEntries(5000))]);
    expect(broken).toBe(0);
    const a = device("a");
    const b = device("b");
    const { messages, added } = a.import(entries, "me", T0);
    expect(added).toBe(5000);
    for (const payload of messages)
      expect(byteLength({ payload })).toBeLessThanOrEqual(128_000);
    deliver(b, random(1).shuffle(messages));
    expect(view(b)).toBe(view(a));
    expect(b.entries()).toHaveLength(5000);
    expect(b.entries()[2]).toEqual({
      id: entries[2]!.id,
      label: "lunch",
      start: entries[2]!.start,
      end: entries[2]!.end,
      isBreak: true,
      deleted: false,
      owner: "me",
    });
  });

  test("importing twice changes nothing", () => {
    const { entries } = readBackups([backup(oldEntries(10))]);
    const a = device("a");
    a.import(entries, "me", T0);
    const before = view(a);
    expect(a.import(entries, "me", T0 + 1)).toEqual({
      messages: [],
      added: 0,
      completed: 0,
      skipped: 10,
    });
    expect(view(a)).toBe(before);
  });

  test("goals, settings and confirmed lengths survive a move to another chat", () => {
    const a = device("a");
    const long = { ...oldEntries(1)[0]!, confirmed: 14 * HOUR };
    a.setGoal("website", 40, T0);
    a.setGoal("removed", 5, T0);
    a.setGoal("removed", 0, T0 + 1);
    a.changeSetting("afterwards", true, T0);
    const file = JSON.stringify({
      format_version: 1,
      content: [long],
      settings: { ...a.settingsOf("me"), name: "x", "goal:bad": null },
    });

    const { entries, settings } = readBackups([file]);
    // the address of an account differs from chat to chat
    const b = device("b", "me again");
    b.setGoal("mine", 1, T0);
    const { messages } = b.import(entries, "me again", T0, settings);
    expect(messages).toHaveLength(1);
    expect(b.goals("me again")).toEqual(
      new Map([
        ["website", 40],
        ["mine", 1],
      ]),
    );
    expect(b.setting("afterwards")).toBe(true);
    expect(b.nameOf("me again")).toBe("me again");
    expect(b.entries()[0]!.confirmed).toBe(14 * HOUR);

    // what was changed since then stays, and a second import does nothing
    b.setGoal("website", 20, T0 + 1);
    expect(b.import(entries, "me again", T0 + 2, settings).messages).toEqual(
      [],
    );
    expect(b.goals("me again").get("website")).toBe(20);
  });

  test("two devices import the same file while offline", () => {
    const { entries } = readBackups([backup(oldEntries(3))]);
    const x = device("a").import(entries, "me", T0).messages;
    const y = device("b").import(entries, "me", T0 + 1).messages;
    const views = new Set<string>();
    for (const order of orders([...x, ...y])) {
      const t = device("c");
      deliver(t, order);
      expect(t.entries()).toHaveLength(3);
      views.add(view(t));
    }
    expect(views.size).toBe(1);
  });

  test("the owner is the one chosen at import, not the one who imports", () => {
    const { entries } = readBackups([backup(oldEntries(3))]);
    const a = device("a", "me");
    a.import(entries, "you", T0);
    expect(a.entriesOf("you")).toHaveLength(3);
    expect(a.entriesOf("me")).toHaveLength(0);
  });

  test("an import never undoes an edit or a delete", () => {
    const { entries } = readBackups([backup(oldEntries(2))]);
    const a = device("a");
    const b = device("b");
    deliver(b, a.import(entries, "me", T0).messages);
    const [first, second] = entries;
    const edits = [
      ...a.change(first!.id, { label: "renamed" }, T0 + 1),
      ...a.delete(second!.id, T0 + 2),
    ];
    // a third device imports the same backup later, without knowing the edits
    const c = device("c");
    const late = c.import(entries, "me", T0 + HOUR).messages;
    for (const list of [
      [...edits, ...late],
      [...late, ...edits],
    ]) {
      const t = device("t");
      deliver(t, list);
      expect(t.entry(first!.id)?.label).toBe("renamed");
      expect(t.entry(second!.id)?.deleted).toBe(true);
    }
    expect(a.import(entries, "me", T0 + HOUR).added).toBe(0);
  });

  test("an entry cut in two by monthly exports is joined again", () => {
    const [e] = oldEntries(1);
    const cut = e!.start + 1000;
    const { entries } = readBackups([
      backup([{ ...e, end: cut }]),
      backup([{ ...e, start: cut }]),
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ start: e!.start, end: e!.end });
  });

  test("a single month without the next one leaves a cut entry open", () => {
    const [e] = oldEntries(1);
    const end = new Date(2025, 0, 31, 23, 59, 59, 999).getTime();
    const cut = backup([{ ...e, start: end - HOUR, end }]);
    expect(readBackups([cut]).entries[0]!.end).toBeUndefined();
    const usual = backup([{ ...e, start: end - HOUR, end: end - 1 }]);
    expect(readBackups([usual]).entries[0]!.end).toBe(end - 1);
  });

  test("months imported one after the other are joined as well", () => {
    const month = new Date(2026, 1, 1).getTime();
    const id = "over midnight";
    const january = backup([
      { id, label: "x", start: month - 2 * HOUR, end: month - 1 },
    ]);
    const february = backup([
      { id, label: "x", start: month, end: month + HOUR },
    ]);
    for (const files of orders([january, february])) {
      const a = device("a");
      const b = device("b");
      const messages = files.flatMap((file) => {
        const result = a.import(readBackups([file]).entries, "me", T0);
        expect(result.added + result.completed).toBe(1);
        return result.messages;
      });
      expect(a.entries()).toMatchObject([
        { start: month - 2 * HOUR, end: month + HOUR },
      ]);
      deliver(b, messages.reverse());
      expect(view(b)).toBe(view(a));
      // and once more changes nothing
      for (const file of files)
        expect(
          a.import(readBackups([file]).entries, "me", T0).messages,
        ).toEqual([]);
    }
  });

  test("a missing end from a backup never replaces what the user did", () => {
    const start = T0 - 5 * HOUR;
    const open = readBackups([backup([{ id: "1", label: "x", start }])]);
    const ended = readBackups([
      backup([{ id: "1", label: "x", start, end: start + HOUR }]),
    ]);
    const a = device("a");
    a.import(open.entries, "me", T0);
    a.stop("1", T0, T0);
    a.import(ended.entries, "me", T0 + 1);
    expect(a.entry("1")!.end).toBe(T0);
    a.change("1", { end: null }, T0 + 2);
    a.import(ended.entries, "me", T0 + 3);
    expect(a.entry("1")!.end).toBeUndefined();
    a.delete("1", T0 + 4);
    expect(a.import(ended.entries, "me", T0 + 5).skipped).toBe(1);
  });

  test("a timer that was still running stays open", () => {
    const [e] = oldEntries(1);
    const { entries } = readBackups([backup([{ ...e, end: undefined }])]);
    const a = device("a");
    a.import(entries, "me", T0);
    expect(a.entries()[0]!.end).toBeUndefined();
  });

  test("broken entries are counted, deleted ones left out", () => {
    const [x, y] = oldEntries(2);
    const { entries, broken } = readBackups([
      backup([
        x,
        { ...y, deleted: true },
        { id: 5 },
        null,
        { ...y, start: "x" },
      ]),
    ]);
    expect(entries).toHaveLength(1);
    expect(broken).toBe(3);
  });

  test("other files are refused", () => {
    expect(() => readBackups(["[]"])).toThrow("not a backup");
    expect(() => readBackups(["{}"])).toThrow("not a backup");
    expect(() => readBackups(["oops"])).toThrow();
    expect(() => readBackups([backup([], 2)])).toThrow("newer version");
  });
});

describe("updates of the old app", () => {
  const update = (action: object, action_ts: number) => ({
    action,
    action_ts,
    user: "me",
  });

  test("a history with every kind of update reads the same in every order", () => {
    const history = [
      update({ type: "SE", id: "x", label: "one", ts: T0 }, T0),
      update(
        { type: "EE", id: "x", ts: T0 + HOUR, is_break: false },
        T0 + HOUR,
      ),
      update({ type: "ME", id: "x", new_label: "renamed" }, T0 + 2 * HOUR),
      update(
        {
          type: "CE",
          id: "y",
          label: "two",
          start: T0,
          end: T0 + 1,
          is_break: true,
        },
        T0 + 3,
      ),
      update({ type: "DEL", id: "y" }, T0 + 4),
      update({ type: "SDT", title: "Work" }, T0 + 5),
    ];
    const views = new Set<string>();
    for (const order of orders(history)) {
      const t = device("t");
      deliver(t, order);
      views.add(view(t));
      expect(t.title()).toBe("Work");
      expect(t.entry("x")).toMatchObject({ label: "renamed", end: T0 + HOUR });
      expect(t.entry("y")).toMatchObject({ isBreak: true, deleted: true });
    }
    expect(views.size).toBe(1);
  });

  test("an import update, and new edits on top of it", () => {
    const t = device("t");
    deliver(t, [update({ type: "I", entries: oldEntries(3) }, T0)]);
    const id = t.entries()[0]!.id;
    deliver(t, [update({ type: "ME", id, new_label: "old app" }, T0 + HOUR)]);
    t.change(id, { label: "new app" }, T0);
    expect(t.entries()).toHaveLength(3);
    expect(t.entry(id)?.label).toBe("new app");
  });

  test("broken old updates are skipped", () => {
    const t = device("t");
    deliver(t, [
      { action: null },
      update({ type: "I" }, T0),
      update({ type: "I", entries: [null, 3] }, T0),
      update({ type: "SE" }, T0),
      update({ type: "XX", id: "x" }, T0),
    ]);
    expect(t.entries()).toEqual([]);
  });
});
