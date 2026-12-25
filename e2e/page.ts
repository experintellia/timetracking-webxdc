// What the tests of the webxdc app and of the website both need.
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { launch, type Page } from "puppeteer-core";

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
};

/** Serves a built app under `base`. `extra` are files that are not in the folder. */
export async function serve(
  folder: string,
  base = "/",
  extra: Record<string, string> = {},
): Promise<Server> {
  const dist = path.resolve(import.meta.dirname, "..", folder);
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, "http://localhost");
    try {
      if (!pathname.startsWith(base)) throw new Error("outside of the app");
      const file = pathname.slice(base.length) || "index.html";
      const content =
        extra[file] ?? (await readFile(path.join(dist, path.normalize(file))));
      response.setHeader(
        "content-type",
        TYPES[path.extname(file)] ?? "application/octet-stream",
      );
      response.end(content);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return server;
}

export const launchChrome = () =>
  launch({
    ...(process.env.CHROME
      ? { executablePath: process.env.CHROME }
      : { channel: "chrome" }),
    args: ["--no-sandbox", "--no-proxy-server", "--lang=en-US"],
    env: { ...process.env, LANG: "en_US.UTF-8", TZ: "Europe/Berlin" },
  });

export const textOf = (page: Page) =>
  page.evaluate(() => document.body.innerText);

/** Waits until the page shows the text. Upper and lower case do not matter. */
export async function sees(page: Page, text: string | RegExp) {
  const pattern =
    typeof text === "string"
      ? text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      : text.source;
  try {
    await page.waitForFunction(
      (p) => new RegExp(p, "i").test(document.body.innerText),
      { timeout: 5000 },
      pattern,
    );
  } catch {
    throw new Error(`"${text}" is not in:\n${await textOf(page)}`);
  }
}

/** Clicks the button or link with this name, or else one that begins or ends with it. */
export async function click(page: Page, name: string) {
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
    await page.waitForFunction(find, { timeout: 5000 }, name);
  } catch {
    throw new Error(`no button "${name}" in:\n${await textOf(page)}`);
  }
  const button = await page.evaluateHandle(find, name);
  await button.asElement()!.evaluate((e) => (e as HTMLElement).click());
}

/** Replaces what is in a field. */
export async function fill(page: Page, selector: string, value: string) {
  const field = await page.waitForSelector(selector, { timeout: 5000 });
  await field!.click({ count: 3 });
  await field!.press("Backspace");
  await field!.type(value);
}
