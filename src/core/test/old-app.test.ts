// A made-up backup of two years. It was written by the code of the old app
// (version 0.10.5), which also calculated the totals in old-app.json.
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { writeOds } from "../ods";
import { readBackups } from "../old-format";
import { countOnce, within } from "../time";
import { deliver, device, HOUR, view } from "./helpers";

const read = (name: string) =>
  readFileSync(new URL(`fixtures/${name}.json`, import.meta.url), "utf8");
type Month = {
  year: number;
  month: number;
  a: number;
  b: number;
  labels: Record<string, number>;
};
const old: { now: number; all: number; deleted: number; months: Month[] } =
  JSON.parse(read("old-app"));

const load = (files: string[]) => {
  const { entries, broken } = readBackups(files);
  const tracker = device("a");
  const { messages, added } = tracker.import(entries, "me", old.now);
  return { tracker, messages, added, broken };
};

describe("a made-up backup written by the old app", () => {
  const zone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "Europe/Berlin";
  });
  afterAll(() => {
    process.env.TZ = zone;
  });

  test("every entry arrives, also on a second device", () => {
    const { tracker, messages, added, broken } = load([read("full")]);
    expect(broken).toBe(0);
    expect(added).toBe(old.all - old.deleted);
    const other = device("b");
    deliver(other, [...messages].reverse());
    expect(view(other)).toBe(view(tracker));
    const original = JSON.parse(read("full")).content;
    expect(
      tracker
        .entries()
        .map(({ id, label, start, end }) => [id, label, start, end]),
    ).toEqual(
      original.map((e: Record<string, unknown>) => [
        e.id,
        e.label,
        e.start,
        e.end,
      ]),
    );
  });

  test("24 single months give the same entries as one full backup", () => {
    const full = load([read("full")]);
    const monthly = load(JSON.parse(read("monthly")));
    expect(view(monthly.tracker)).toBe(view(full.tracker));
  });

  test("each entry has the same time per label and month as in the old app", () => {
    const entries = load([read("full")]).tracker.entries();
    // the old app subtracts an entry that ends before it starts
    const backwards = entries.filter((e) => (e.end ?? Infinity) < e.start);
    expect(backwards).toHaveLength(1);
    for (const { a, b, labels } of old.months) {
      const sums: Record<string, number> = {};
      for (const e of entries) {
        if (e.isBreak) continue;
        // it also counts open entries up to the end of the month
        const ms = Math.min(e.end ?? b, b) - Math.max(e.start, a);
        const counts =
          ms > 0 || (backwards.includes(e) && e.start >= a && e.start <= b);
        if (counts) sums[e.label] = (sums[e.label] ?? 0) + ms;
      }
      expect(Object.keys(sums).sort()).toEqual(
        Object.keys(labels)
          .filter((l) => labels[l] !== 0)
          .sort(),
      );
      for (const [label, ms] of Object.entries(sums))
        expect(ms, label).toBe(labels[label]);
    }
  });

  test("what the old app got wrong is reported, without a flood", () => {
    const { tracker } = load([read("full")]);
    const issues = tracker.issues("me", old.now);
    const count = (kind: string) =>
      issues.filter((i) => i.kind === kind).length;
    expect(count("never-stopped")).toBe(2);
    expect(count("ends-before-start")).toBe(1);
    expect(count("very-long")).toBeGreaterThan(0);
    expect(count("in-the-future")).toBe(0);
    console.log(
      issues.length,
      "issues:",
      ["very-long", "overlap"].map((k) => `${count(k)} ${k}`).join(", "),
    );
  });

  test("no minute counts twice, and the export has the same total", () => {
    const { tracker } = load([read("full")]);
    const spans = tracker.spans("me", old.now);
    const pieces = countOnce(spans);
    const total = pieces.reduce((sum, p) => sum + p.end - p.start, 0);
    const minutes = new Set<number>();
    const first = Math.min(...spans.map((s) => s.start));
    for (const s of spans)
      for (
        let t = Math.ceil((s.start - first) / 60_000);
        first + t * 60_000 < s.end;
        t++
      )
        minutes.add(t);
    // one sample per minute, so each piece is off by less than a minute
    expect(Math.abs(minutes.size * 60_000 - total)).toBeLessThan(
      spans.length * 60_000,
    );
    const months = old.months.flatMap((m) => within(pieces, m.a, m.b + 1));
    expect(months.reduce((sum, p) => sum + p.end - p.start, 0)).toBe(total);

    const byId = new Map(tracker.entries().map((e) => [e.id, e]));
    const work = pieces.filter((p) => !byId.get(p.id)!.isBreak);
    const hours = Math.floor(
      work.reduce((sum, p) => sum + p.end - p.start, 0) / HOUR,
    );
    const xml = new TextDecoder().decode(
      writeOds(spans.map((s) => ({ ...s, label: byId.get(s.id)!.label }))),
    );
    expect(xml.split("Total, each entry once")[1]).toContain(`"PT${hours}H`);
  });
});
