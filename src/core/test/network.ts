// Simulates devices in one chat: updates arrive late or never, and every device
// is opened only now and then.
import type { Message } from "../format";
import type { Tracker } from "../tracker";
import { DAY, deliver, device, MINUTE, random, T0, view } from "./helpers";

export type Options = {
  devices?: number;
  edits?: number;
  /** share of deliveries that never arrive */
  loss?: number;
  /** clocks of the devices differ by up to this much */
  clocks?: number;
  /** the first device is never opened again after its last edit */
  oneLeaves?: boolean;
};

const STEP = 5 * MINUTE;

export function simulate(seed: number, options: Options = {}) {
  const { devices: count = 4, edits = 160, clocks = 0 } = options;
  let { loss = 0.1 } = options;
  const r = random(seed);
  const devices = Array.from({ length: count }, (_, i) => ({
    tracker: device(`d${i}`),
    clock: count > 1 ? (i / (count - 1) - 0.5) * clocks : 0,
    waiting: [] as Message[],
    /** what the messenger of this device has stored */
    stored: [] as Message[],
  }));
  type Device = (typeof devices)[0];
  let onTheWay: { at: number; to: Device; message: Message }[] = [];
  const count_ = { edits: 0, requests: 0, answers: 0, unasked: 0, bytes: 0 };
  let now = T0;

  const send = (
    from: Device,
    messages: Message[],
    kind: Exclude<keyof typeof count_, "bytes">,
  ) => {
    for (const message of messages) {
      count_[kind]++;
      count_.bytes += JSON.stringify(message).length;
      from.stored.push(message);
      for (const to of devices)
        if (to !== from && !r.chance(loss)) {
          const late = r.chance(0.1) ? r.next() * 8 * STEP : 0;
          onTheWay.push({ at: now + late, to, message });
        }
    }
  };
  const repair = (d: Device) => {
    const messages = d.tracker.core.repair(now + d.clock);
    const kind = messages[0]?.ask
      ? "requests"
      : messages[0]?.re
        ? "answers"
        : "unasked";
    send(d, messages, kind);
  };
  const editSomething = (d: Device) => {
    const t = d.tracker;
    const time = now + d.clock;
    const entry = r.pick(t.entries().slice(-20));
    const what = r.below(6);
    send(
      d,
      !entry || what < 3
        ? t.start(`task ${r.below(9)}`, time)
        : what === 3
          ? t.change(entry.id, { label: `renamed ${r.below(99)}` }, time)
          : what === 4
            ? t.stop(entry.id, time, time)
            : t.delete(entry.id, time),
      "edits",
    );
  };
  const step = (editing: boolean) => {
    now += STEP;
    for (const { to, message } of onTheWay.filter((x) => x.at <= now))
      to.waiting.push(message);
    onTheWay = onTheWay.filter((x) => x.at > now);
    for (const d of devices) {
      if (!editing && options.oneLeaves && d === devices[0]) continue;
      if (!r.chance(0.3)) continue;
      const arrived = r.shuffle(d.waiting);
      d.waiting = [];
      d.stored.push(...arrived);
      deliver(d.tracker, arrived, now + d.clock);
      repair(d);
      if (editing && r.chance(0.25)) editSomething(d);
    }
  };
  const staying = options.oneLeaves ? devices.slice(1) : devices;
  const same = () =>
    new Set(staying.map((d) => view(d.tracker))).size === 1 &&
    staying.every((d) => !Object.keys(d.tracker.core.missing()).length);

  while (count_.edits < edits) step(true);
  const quietSteps = (4 * DAY) / STEP;
  for (let i = 0; i < quietSteps; i++) step(false);
  const sameWhileQuiet = same();
  // one more update that does arrive
  loss = 0;
  editSomething(staying[0]!);
  for (let i = 0; i < quietSteps; i++) step(false);

  // restarting the app reads the stored updates again
  const restarted = staying.every((d) => {
    const again: Tracker = device("restarted");
    deliver(again, d.stored, now);
    return view(again) === view(d.tracker);
  });
  return { sameWhileQuiet, same: same(), restarted, ...count_ };
}
