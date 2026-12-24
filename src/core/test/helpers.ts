import { SyncCore } from "../core";
import type { Message } from "../format";
import { Tracker } from "../tracker";

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** 24 December 2026, 9:00 UTC */
export const T0 = Date.UTC(2026, 11, 24, 9);

/** Random numbers that are the same in every run, so that a failure can be repeated. */
export function random(seed: number) {
  const next = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (n: number) => Math.floor(next() * n);
  return {
    next,
    below,
    chance: (p: number) => next() < p,
    pick: <T>(list: readonly T[]) => list[below(list.length)] as T,
    shuffle<T>(list: readonly T[]): T[] {
      const a = [...list];
      for (let i = a.length - 1; i > 0; i--) {
        const j = below(i + 1);
        [a[i], a[j]] = [a[j] as T, a[i] as T];
      }
      return a;
    },
  };
}

export const device = (id: string, user = "me") =>
  new Tracker(new SyncCore(id), user);

/** What a messenger does: the receiver gets its own copy of the JSON. */
export function deliver(
  to: Tracker,
  messages: readonly unknown[],
  now = T0 + 10 * DAY,
) {
  for (const m of messages) to.receive(JSON.parse(JSON.stringify(m)), now);
}

/** Everything a user can see, in a form that can be compared. */
export const view = (t: Tracker) =>
  JSON.stringify([
    t.title(),
    t.entries().map((e) => Object.entries(e).sort()),
    t.linkRequests(),
  ]);

export function* orders<T>(list: T[]): Generator<T[]> {
  if (list.length < 2) yield list;
  else
    for (const [i, first] of list.entries())
      for (const rest of orders(list.filter((_, j) => j !== i)))
        yield [first, ...rest];
}

export const idOf = (messages: Message[]): string => {
  const change = messages.flatMap((m) => m.c).find((c) => "label" in c.f);
  if (!change) throw new Error("no entry was created");
  return change.k.slice(2);
};
