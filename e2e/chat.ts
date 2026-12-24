// A chat with the built app on several devices, each one in its own browser profile.
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import {
  launch,
  type Browser,
  type BrowserContext,
  type Page,
} from "puppeteer-core";

const DIST = path.resolve(import.meta.dirname, "../dist");
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
};

/** `window.webxdc`, as far as the app uses it. The functions with __ are in `Device`. */
const WEBXDC = `
  let listener;
  let serial = 0;
  let queue = Promise.resolve();
  window.__pull = () =>
    (queue = queue.then(async () => {
      for (const update of JSON.parse(await window.__updates(serial))) {
        serial = update.serial;
        listener?.(update);
      }
    }));
  const base64 = async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  };
  const params = new URLSearchParams(location.search);
  window.webxdc = {
    selfAddr: params.get("user"),
    selfName: params.get("name"),
    sendUpdateMaxSize: 128000,
    sendUpdateInterval: 10000,
    setUpdateListener: (l) => ((listener = l), window.__pull()),
    sendUpdate: (update) => window.__send(JSON.stringify(update.payload)),
    sendToChat: async ({ file }) =>
      window.__file(file.name, await base64(file.blob ?? new Blob([file.plainText]))),
    importFiles: async () =>
      JSON.parse(await window.__import()).map((text) => new File([text], "backup.json")),
  };
`;

declare global {
  interface Window {
    __pull(): void;
  }
}

export class Chat {
  devices: Device[] = [];

  private constructor(
    private browser: Browser,
    private server: Server,
  ) {}

  static async open(): Promise<Chat> {
    const server = createServer(async (request, response) => {
      const { pathname } = new URL(request.url!, "http://localhost");
      const file = pathname === "/" ? "/index.html" : pathname;
      response.setHeader(
        "content-type",
        TYPES[path.extname(file)] ?? "application/octet-stream",
      );
      if (file === "/webxdc.js") return response.end(WEBXDC);
      try {
        response.end(await readFile(path.join(DIST, path.normalize(file))));
      } catch {
        response.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const browser = await launch({
      ...(process.env.CHROME
        ? { executablePath: process.env.CHROME }
        : { channel: "chrome" }),
      args: ["--no-sandbox", "--no-proxy-server", "--lang=en-US"],
      env: { ...process.env, LANG: "en_US.UTF-8", TZ: "Europe/Berlin" },
    });
    return new Chat(browser, server);
  }

  /** Someone opens the app. Devices with the same `user` belong to one account. */
  async join(user: string, name = user): Promise<Device> {
    const { port } = this.server.address() as AddressInfo;
    const context = await this.browser.createBrowserContext();
    const url = `http://127.0.0.1:${port}/?${new URLSearchParams({ user, name })}`;
    const device = new Device(this, context, url);
    // the messenger resends old updates to newcomers
    device.received = [...(this.devices[0]?.received ?? [])];
    this.devices.push(device);
    await device.open();
    return device;
  }

  async close() {
    await this.browser.close();
    this.server.close();
  }
}

export class Device {
  page!: Page;
  /** what the messenger stored for the app */
  received: string[] = [];
  /** while this is set, nothing gets in or out */
  offline = false;
  /** errors that were not caught */
  errors: string[] = [];
  /** files that the app sent to a chat */
  files: { name: string; data: Buffer }[] = [];

  private outbox: string[] = [];
  private inbox: string[] = [];
  private toImport: string[] = [];

  constructor(
    private chat: Chat,
    private context: BrowserContext,
    private url: string,
  ) {}

  /** Opens the app, or closes it and opens it again. */
  async open() {
    await this.page?.close();
    this.page = await this.context.newPage();
    await this.page.setViewport({ width: 390, height: 760 });
    this.page.on("pageerror", (error) => this.errors.push(String(error)));
    await this.page.exposeFunction("__updates", (serial: number) =>
      JSON.stringify(
        this.received.slice(serial).map((payload, i) => ({
          payload: JSON.parse(payload),
          serial: serial + i + 1,
          max_serial: this.received.length,
        })),
      ),
    );
    await this.page.exposeFunction("__send", (payload: string) => {
      this.receive(payload);
      if (this.offline) this.outbox.push(payload);
      else this.deliver(payload);
    });
    await this.page.exposeFunction("__file", (name: string, data: string) => {
      this.files.push({ name, data: Buffer.from(data, "base64") });
    });
    await this.page.exposeFunction("__import", () =>
      JSON.stringify(this.toImport),
    );
    await this.page.goto(this.url);
    await this.page.waitForSelector(".btm-nav");
  }

  private receive(payload: string) {
    this.received.push(payload);
    // fails when the page is closed, which then gets it when it opens
    this.page.evaluate(() => window.__pull()).catch(() => {});
  }

  private deliver(payload: string) {
    for (const other of this.chat.devices)
      if (other !== this)
        if (other.offline) other.inbox.push(payload);
        else other.receive(payload);
  }

  /** Updates that piled up arrive in the wrong order, which is the harder case. */
  goOnline() {
    this.offline = false;
    for (const payload of this.inbox.splice(0).reverse()) this.receive(payload);
    for (const payload of this.outbox.splice(0).reverse())
      this.deliver(payload);
  }

  // ---- what a user does ----------------------------------------------------------

  text = () => this.page.evaluate(() => document.body.innerText);

  /** Waits until the page shows the text. Upper and lower case do not matter. */
  async sees(text: string | RegExp) {
    const pattern =
      typeof text === "string"
        ? text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        : text.source;
    try {
      await this.page.waitForFunction(
        (p) => new RegExp(p, "i").test(document.body.innerText),
        { timeout: 5000 },
        pattern,
      );
    } catch {
      throw new Error(`"${text}" is not in:\n${await this.text()}`);
    }
  }

  /** Clicks the button or link with this name, or else one that begins or ends with it. */
  async click(name: string) {
    const find = (name: string) => {
      const all = [
        ...document.querySelectorAll<HTMLElement>("button, a, label, summary"),
      ].filter((e) => e.offsetParent !== null);
      const text = (e: HTMLElement) =>
        e.getAttribute("aria-label") ?? e.textContent!.trim();
      return (
        all.find((e) => text(e) === name) ??
        all.find((e) => text(e).startsWith(name)) ??
        all.find((e) => text(e).endsWith(name))
      );
    };
    try {
      await this.page.waitForFunction(find, { timeout: 5000 }, name);
    } catch {
      throw new Error(`no button "${name}" in:\n${await this.text()}`);
    }
    const button = await this.page.evaluateHandle(find, name);
    await button.asElement()!.evaluate((e) => (e as HTMLElement).click());
  }

  /** Replaces what is in a field. */
  async fill(selector: string, value: string) {
    const field = await this.page.waitForSelector(selector, { timeout: 5000 });
    await field!.click({ count: 3 });
    await field!.press("Backspace");
    await field!.type(value);
  }

  choose = (label: string, value: string) =>
    this.page.select(`select[aria-label="${label}"]`, value);

  async start(task: string) {
    await this.click("Track");
    await this.fill('input[aria-label="What are you working on?"]', task);
    await this.click("Start");
  }

  async import(content: unknown[]) {
    this.toImport = [
      JSON.stringify({
        what: "timetracking Webxdc data",
        format_version: 1,
        content,
      }),
    ];
    await this.importFile();
  }

  async importFile(text?: string) {
    if (text !== undefined) this.toImport = [text];
    await this.click("More");
    await this.click("Backup");
    await this.click("Import Backup");
    await this.sees(/Imported \d+ entries/);
    await this.click("Ok");
  }
}
