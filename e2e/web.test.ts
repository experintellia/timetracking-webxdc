import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Browser, Page } from "puppeteer-core";
import { afterEach, beforeEach, expect, test } from "vitest";
import { click, fill, launchChrome, sees, serve, textOf } from "./page";

let server: Server;
let browser: Browser;
let downloads: string;
let errors: string[];

beforeEach(async () => {
  errors = [];
  downloads = await mkdtemp(path.join(tmpdir(), "timetracking-"));
  // in a folder, like on GitHub Pages
  server = await serve("dist-web", "/time/");
  browser = await launchChrome();
});

afterEach(async () => {
  await browser.close();
  server.close();
  await rm(downloads, { recursive: true });
  expect(errors).toEqual([]);
});

async function open(): Promise<Page> {
  const page = await browser.newPage();
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`missing: ${response.url()}`);
  });
  const { port } = server.address() as AddressInfo;
  await page.goto(`http://127.0.0.1:${port}/time/`);
  return page;
}

async function start(page: Page, task: string) {
  await fill(page, 'input[aria-label="What are you working on?"]', task);
  await click(page, "Start");
}

/** Closes the page once the task is stored. It is on the screen a bit earlier. */
async function closeWhenSaved(page: Page, task: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<string>((resolve, reject) => {
              const request = indexedDB.open("timetracking");
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const all = request.result
                  .transaction("updates")
                  .objectStore("updates")
                  .getAll();
                all.onerror = () => reject(all.error);
                all.onsuccess = () => {
                  request.result.close();
                  resolve(JSON.stringify(all.result));
                };
              };
            }),
        ),
      { timeout: 5000 },
    )
    .toContain(task);
  await page.close();
}

test("entries are still there after closing the website", async () => {
  let page = await open();
  await sees(page, /Start your first task/);
  await start(page, "website: design");
  await sees(page, /website: design\s+0:00:\d\d/);
  await start(page, "meeting");
  await sees(page, /meeting\s+0:00:\d\d/);
  await closeWhenSaved(page, "meeting");

  page = await open();
  await sees(page, /meeting\s+0:00:\d\d/);
  await sees(page, /website: design/);
});

test("a second tab waits for the first one", async () => {
  const first = await open();
  await start(first, "in the first tab");
  await sees(first, /in the first tab\s+0:00:\d\d/);
  const second = await open();
  await sees(second, /already open in another tab/);
  await first.bringToFront();
  await start(first, "also in the first tab");
  await sees(first, /also in the first tab\s+0:00:\d\d/);
  await first.close();
  await second.bringToFront();
  await sees(second, /also in the first tab\s+0:00:\d\d/);
  expect(await textOf(second)).not.toMatch(/another tab/);
});

test("a backup is downloaded and can be imported", async () => {
  const page = await open();
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", {
    behavior: "allow",
    downloadPath: downloads,
  });
  const start = Date.now() - 5 * 3_600_000;
  const file = path.join(downloads, "old.json");
  await writeFile(
    file,
    JSON.stringify({
      what: "timetracking Webxdc data",
      format_version: 1,
      content: [
        { id: "1", label: "from a backup", start, end: start + 3_600_000 },
      ],
    }),
  );
  await click(page, "More");
  await click(page, "Backup");
  await sees(page, /only in this browser/);
  const [chooser] = await Promise.all([
    page.waitForFileChooser(),
    click(page, "Import Backup"),
  ]);
  await chooser.accept([file]);
  await sees(page, /Imported 1 entries/);
  await click(page, "Ok");

  await click(page, "Export Backup");
  await expect
    .poll(async () =>
      (await readdir(downloads)).filter((n) => n.endsWith(".ttxdc.json")),
    )
    .toHaveLength(1);
  const [backup] = (await readdir(downloads)).filter((n) =>
    n.endsWith(".ttxdc.json"),
  );
  const { content } = JSON.parse(
    await readFile(path.join(downloads, backup!), "utf8"),
  );
  expect(content).toMatchObject([{ label: "from a backup", start }]);
});

test("it opens without internet", async () => {
  let page = await open();
  await start(page, "on the train");
  await sees(page, /on the train\s+0:00:\d\d/);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await closeWhenSaved(page, "on the train");
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/time/`;
  server.close();
  server.closeAllConnections();
  await expect(fetch(url)).rejects.toThrow();

  page = await browser.newPage();
  await page.goto(url);
  await sees(page, /on the train\s+0:00:\d\d/);
});

test("a new version shows up the second time it is opened", async () => {
  const site = path.join(downloads, "site");
  await cp(path.resolve(import.meta.dirname, "../dist-web"), site, {
    recursive: true,
  });
  server.close();
  server = await serve(site, "/time/");

  let page = await open();
  await start(page, "before the update");
  await sees(page, /before the update\s+0:00:\d\d/);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await closeWhenSaved(page, "before the update");

  const change = async (file: string, from: RegExp, to: string) => {
    const name = path.join(site, file);
    const old = await readFile(name, "utf8");
    expect(old).toMatch(from);
    await writeFile(name, old.replace(from, to));
  };
  await change("index.html", /<title>/, "<title>New ");
  await change("sw.js", /"timetracking-" \+ "\w+"/, '"timetracking-new"');

  page = await open();
  await expect
    .poll(() => page.evaluate(() => caches.keys()), { timeout: 5000 })
    .toEqual(["timetracking-new"]);
  await page.close();
  page = await open();
  expect(await page.title()).toBe("New TimeTracking");
  await sees(page, /before the update\s+0:00:\d\d/);
});
