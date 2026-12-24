import { expect, test } from "vitest";
import type { Message } from "../format";
import { deliver, device, MINUTE, random, T0, view } from "./helpers";

const HISTORIES = 2000;

test(`${HISTORIES} random histories end the same in every order`, () => {
  for (let seed = 1; seed <= HISTORIES; seed++) {
    const r = random(seed);
    const devices = [device("a", "me"), device("b", "me"), device("c", "you")];
    const all: Message[] = [];
    let now = T0;
    for (let step = 0; step < 10; step++) {
      // clocks differ, stand still and jump back
      now += r.below(4 * MINUTE) - MINUTE;
      const t = r.pick(devices);
      const entry = r.pick(t.entries());
      const what = r.below(8);
      const sent =
        !entry || what < 3
          ? t.start(`task ${step}`, now)
          : what === 3
            ? t.change(entry.id, { label: `renamed ${step}` }, now)
            : what === 4
              ? t.stop(entry.id, now, now, r.chance(0.3))
              : what === 5
                ? t.delete(entry.id, now)
                : what === 6
                  ? t.restore(entry.id, now)
                  : t.link(r.pick(["me", "you"]), now, r.chance(0.7));
      all.push(...sent);
      for (const other of devices)
        if (other !== t && r.chance(0.5)) deliver(other, sent);
    }
    // the devices that made the history, after they got everything
    for (const t of devices) deliver(t, r.shuffle(all));
    const seen = (t: (typeof devices)[0]) =>
      JSON.stringify(t.entries().map((e) => Object.entries(e).sort()));
    const expected = seen(devices[0]!);
    for (const t of devices) expect(seen(t), `seed ${seed}`).toBe(expected);
    // new devices that read it in other orders, with some updates arriving twice
    const reference = view(devices[0]!);
    for (let i = 0; i < 8; i++) {
      const t = device("reader");
      deliver(t, r.shuffle([...all, ...all.filter(() => r.chance(0.2))]));
      expect(view(t), `seed ${seed}`).toBe(reference);
      expect(t.core.missing(), `seed ${seed}`).toEqual({});
    }
  }
}, 60_000);
