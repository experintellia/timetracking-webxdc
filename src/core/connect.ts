import { SyncCore } from "./core";
import type { Message } from "./format";
import { Tracker } from "./tracker";

type Update = { payload: unknown; serial: number; max_serial: number };

/** The part of `window.webxdc` that is used here. */
export type Webxdc = {
  selfAddr: string;
  sendUpdateMaxSize?: number;
  setUpdateListener(
    listener: (update: Update) => void,
    serial: number,
  ): Promise<void> | void;
  sendUpdate(update: { payload: unknown; document?: string }, text: ""): void;
};

const DEVICE_KEY = "device";

const newDeviceId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
    (b % 36).toString(36),
  ).join("");

/**
 * Connects the tracker to the messenger. Resolves once all stored updates are
 * loaded. Pass what a tracker method returns to `send`.
 */
export async function connect(
  webxdc: Webxdc,
  {
    onChange = () => {},
    storage = localStorage as Pick<Storage, "getItem" | "setItem">,
    clock = Date.now,
  } = {},
) {
  const takeNewId = () => {
    const id = newDeviceId();
    storage.setItem(DEVICE_KEY, id);
    return id;
  };
  const core = new SyncCore(
    storage.getItem(DEVICE_KEY) ?? takeNewId(),
    webxdc.sendUpdateMaxSize,
  );
  const tracker = new Tracker(core, webxdc.selfAddr);
  let loaded = false;
  let shown = -1;
  /** Not for the copy of an own update that the messenger returns, for example. */
  const showChange = () => {
    if (shown === core.revision) return;
    shown = core.revision;
    onChange();
  };

  await webxdc.setUpdateListener((update) => {
    tracker.receive(update.payload, clock());
    if (core.clash) core.setDevice(takeNewId());
    if (loaded && update.serial === update.max_serial) showChange();
  }, 0);
  loaded = true;
  showChange();

  const send = (messages: Message[], document?: string) => {
    for (const payload of messages)
      webxdc.sendUpdate(
        { payload, ...(document !== undefined && { document }) },
        "",
      );
    showChange();
  };

  return {
    tracker,
    send,
    /** call once a minute while the app is open */
    repair: () => send(core.repair(clock())),
  };
}
