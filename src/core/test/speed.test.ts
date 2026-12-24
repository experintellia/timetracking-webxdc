import { expect, test } from "vitest";
import type { Message } from "../format";
import { deliver, device, HOUR, T0 } from "./helpers";
import { countOnce, perDay } from "../time";

test("ten years of entries load quickly", () => {
  const a = device("a");
  const stored: Message[] = [];
  const count = 40_000;
  const start = T0 - count * HOUR;
  // the core alone, because starting tasks through the tracker sorts every time
  for (let i = 0; i < count; i++) {
    const now = start + i * HOUR;
    stored.push(
      ...a.core.edit(
        [
          { key: `e:${i - 1}`, fields: { end: now } },
          { key: `e:${i}`, fields: { label: "task", start: now, owner: "me" } },
        ],
        now,
      ),
    );
  }
  const text = JSON.stringify(stored);
  const begin = performance.now();
  const b = device("b");
  deliver(b, JSON.parse(text), T0);
  const loaded = performance.now();
  const days = perDay(countOnce(b.spans("me", T0)));
  expect(b.issues("me", T0)).toEqual([]);
  const shown = performance.now();
  expect(days.size).toBeGreaterThan(1600);
  console.log(
    `${count} tasks: ${(text.length / 1e6).toFixed(1)} MB stored, loaded in ${Math.round(loaded - begin)} ms, totals in ${Math.round(shown - loaded)} ms`,
  );
  // generous, because test machines differ
  expect(shown - begin).toBeLessThan(10_000);
}, 60_000);
