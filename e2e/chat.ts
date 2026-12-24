// A chat with the built app on several devices, each one in its own browser profile.
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Browser, BrowserContext, Page } from "puppeteer-core";
import { click, fill, launchChrome, sees, serve, textOf } from "./page";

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
    const server = await serve("dist", "/", { "webxdc.js": WEBXDC });
    const browser = await launchChrome();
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

  text = () => textOf(this.page);
  sees = (text: string | RegExp) => sees(this.page, text);
  click = (name: string) => click(this.page, name);
  fill = (selector: string, value: string) => fill(this.page, selector, value);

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
