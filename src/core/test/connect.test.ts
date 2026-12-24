import { expect, test } from "vitest";
import { connect, type Webxdc } from "../connect";
import { DAY, idOf, MINUTE, T0, view } from "./helpers";

type Update = Parameters<Parameters<Webxdc["setUpdateListener"]>[0]>[0];

/** Stand-in for a chat in a messenger. */
class Chat {
  apps: { stored: unknown[]; listener?: (u: Update) => void }[] = [];
  lose = false;

  webxdc(app: Chat["apps"][0], selfAddr = "me"): Webxdc {
    const show = (a: Chat["apps"][0], from: number) => {
      for (let i = from; i < a.stored.length; i++)
        a.listener?.({
          payload: a.stored[i],
          serial: i + 1,
          max_serial: a.stored.length,
        });
    };
    return {
      selfAddr,
      setUpdateListener: async (listener, serial) => {
        app.listener = listener;
        show(app, serial);
      },
      sendUpdate: ({ payload }) => {
        for (const a of this.apps)
          if (a === app || !this.lose) {
            a.stored.push(JSON.parse(JSON.stringify(payload)));
            show(a, a.stored.length - 1);
          }
      },
    };
  }
  join() {
    const app: Chat["apps"][0] = { stored: [] };
    this.apps.push(app);
    return app;
  }
}
const memory = (data: Record<string, string> = {}) => ({
  data,
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => void (data[k] = v),
});

test("two apps in one chat, with a restart and a lost update", async () => {
  const chat = new Chat();
  const [one, two] = [chat.join(), chat.join()];
  let now = T0;
  const clock = () => now;
  const store = memory();
  const a = await connect(chat.webxdc(one), { storage: store, clock });
  let changes = 0;
  const b = await connect(chat.webxdc(two), {
    storage: memory(),
    clock,
    onChange: () => changes++,
  });
  const before = changes;
  a.send(a.tracker.start("task", now));
  expect(changes).toBe(before + 1);
  expect(b.tracker.running("me", now)?.label).toBe("task");

  chat.lose = true;
  now += MINUTE;
  a.send(a.tracker.start("lost", now));
  chat.lose = false;
  now += DAY;
  b.send(b.tracker.start("next day", now));
  expect(view(a.tracker)).not.toBe(view(b.tracker));
  a.repair();
  expect(view(a.tracker)).toBe(view(b.tracker));

  const restarted = await connect(chat.webxdc(one), { storage: store, clock });
  expect(view(restarted.tracker)).toBe(view(a.tracker));
  expect(Object.keys(store.data)).toHaveLength(1);
  // it goes on counting where it stopped
  const id = idOf(restarted.tracker.start("again", ++now));
  expect(restarted.tracker.core.clash).toBe(false);
  expect(id).toBeTruthy();
});

test("the app is told about a change once, although its own update comes back", async () => {
  const chat = new Chat();
  let changes = 0;
  const app = await connect(chat.webxdc(chat.join()), {
    storage: memory(),
    clock: () => T0,
    onChange: () => changes++,
  });
  expect(changes).toBe(1);
  app.send(app.tracker.start("task", T0));
  expect(changes).toBe(2);
  app.repair();
  expect(changes).toBe(2);
});

test("a copied installation takes a new ID by itself", async () => {
  const chat = new Chat();
  const stores = [memory({ device: "same" }), memory({ device: "same" })];
  const apps = [chat.join(), chat.join()];
  const [a, b] = await Promise.all(
    apps.map((app, i) =>
      connect(chat.webxdc(app), { storage: stores[i]!, clock: () => T0 }),
    ),
  );
  chat.lose = true;
  a!.send(a!.tracker.start("on a", T0));
  chat.lose = false;
  b!.send(b!.tracker.start("on b", T0));
  // a noticed that its number was used by someone else
  expect(stores[0]!.data.device).not.toBe("same");
  expect(stores[1]!.data.device).toBe("same");
  a!.send(a!.tracker.start("again on a", T0 + 1));
  expect(view(a!.tracker)).toBe(view(b!.tracker));
});
