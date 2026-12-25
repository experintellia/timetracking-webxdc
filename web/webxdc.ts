// `window.webxdc` for a normal website: what the messenger does for the app,
// done by the browser. Everything stays in this browser, nothing is sent.
import "@webxdc/types/global";
import type { ReceivedStatusUpdate, Webxdc } from "@webxdc/types";

type Listener = (update: ReceivedStatusUpdate<unknown>) => void;

const LOCK = "timetracking";

const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** The updates of the app, each one under its serial number. */
const database = (() => {
  const request = indexedDB.open("timetracking", 1);
  request.onupgradeneeded = () =>
    request.result.createObjectStore("updates", { autoIncrement: true });
  return settled(request);
})();

/** A message on top of the app, in place of it. */
const notice = (text: string) => {
  const element = document.createElement("div");
  element.setAttribute("role", "alert");
  element.style.cssText =
    "position:fixed;inset:0;z-index:9999;display:grid;place-items:center;" +
    "padding:2rem;text-align:center;background:Canvas;color:CanvasText";
  element.textContent = text;
  document.body.append(element);
  return () => element.remove();
};

/**
 * Two tabs would be the same device twice, and each would miss what the other
 * one does. So the second one waits until the first one is closed.
 */
async function onlyTab() {
  // old browsers, and pages without https
  if (!navigator.locks) return;
  let waiting: (() => void) | undefined;
  const timer = setTimeout(() => {
    waiting = notice(
      "Time tracking is already open in another tab. Close it there to go on here.",
    );
  }, 300);
  await new Promise<void>((resolve) => {
    // kept until the tab is closed
    navigator.locks.request(LOCK, () => (resolve(), new Promise(() => {})));
  });
  clearTimeout(timer);
  waiting?.();
}

let listener: Listener | undefined;
/** Updates are stored and handed over one after the other. */
let queue: Promise<unknown> = Promise.resolve();

async function store(update: object) {
  try {
    const transaction = (await database).transaction("updates", "readwrite");
    // Only then is it stored. A full disk can still show up after `add` is done.
    const stored = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
    const added = settled(transaction.objectStore("updates").add(update));
    // do not wait for more, the tab may be closed any moment
    transaction.commit?.();
    const [serial] = await Promise.all([added.then(Number), stored]);
    listener?.({ payload: undefined, ...update, serial, max_serial: serial });
  } catch (error) {
    console.error("could not save", error);
    notice(
      "This browser could not save your last change. Free some space or leave private browsing, then load this page again.",
    );
  }
}

async function load(newListener: Listener, after: number) {
  await onlyTab();
  const updates = (await database)
    .transaction("updates")
    .objectStore("updates");
  const range = IDBKeyRange.lowerBound(after, true);
  const [serials, stored] = await Promise.all([
    settled(updates.getAllKeys(range)),
    settled(updates.getAll(range)),
  ]);
  const max_serial = Number(serials[serials.length - 1] ?? after);
  serials.forEach((serial, i) =>
    newListener({ ...stored[i], serial: Number(serial), max_serial }),
  );
  listener = newListener;
}

const webxdc: Partial<Webxdc<unknown>> = {
  selfAddr: "me",
  selfName: "Me",
  sendUpdateInterval: 0,
  sendUpdateMaxSize: 1_000_000,

  setUpdateListener(newListener, serial = 0) {
    queue = queue
      .then(() => load(newListener, serial))
      .catch((error) => {
        console.error("could not load", error);
        notice(
          "This browser does not let the app store anything. Leave private browsing or allow website data, then load this page again.",
        );
      });
    return queue as Promise<void>;
  },

  sendUpdate(update) {
    // ask the browser not to delete the data when space gets low
    navigator.storage?.persist?.().catch(() => {});
    const copy = JSON.parse(JSON.stringify(update));
    queue = queue.then(() => store(copy));
  },

  /** There is no chat here, so files are downloaded. */
  async sendToChat({ file }) {
    if (!file) return;
    const blob =
      "blob" in file
        ? file.blob
        : "plainText" in file
          ? new Blob([file.plainText])
          : await (await fetch(`data:;base64,${file.base64}`)).blob();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  },

  importFiles({ extensions = [], mimeTypes = [], multiple = false }) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = [...extensions, ...mimeTypes].join(",");
    input.multiple = multiple;
    return new Promise((resolve) => {
      input.onchange = () => resolve([...(input.files ?? [])]);
      input.oncancel = () => resolve([]);
      input.click();
    });
  },
};

window.webxdc = webxdc as Webxdc<any>;

// see sw.js
if (import.meta.env.PROD)
  navigator.serviceWorker
    ?.register("sw.js")
    // looks for a new version now, which the browser may put off otherwise
    .then(async (registration) => {
      if (navigator.onLine) await registration.update();
    })
    .catch((error) => console.warn("no check for a new version", error));
