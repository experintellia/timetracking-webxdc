import { afterEach, beforeEach, expect, test } from "vitest";
import { Chat, type Device } from "./chat";

const HOUR = 3_600_000;

let chat: Chat;
beforeEach(async () => {
  chat = await Chat.open();
});
afterEach(async () => {
  const errors = chat.devices.flatMap((d) => d.errors);
  await chat.close();
  expect(errors).toEqual([]);
});

/** Everything but running clocks. */
const still = async (device: Device) =>
  (await device.text()).replace(/\d+:\d+:\d+|\d+ ?s\b/g, "");

const entry = (id: string, label: string, hoursAgo: number, hours?: number) => {
  const start = Date.now() - hoursAgo * HOUR;
  return {
    id,
    label,
    start,
    ...(hours !== undefined && { end: start + hours * HOUR }),
  };
};

test("one person on two devices, another one in the same chat", async () => {
  const phone = await chat.join("sam@x", "Sam");
  const laptop = await chat.join("sam@x", "Sam");
  const dana = await chat.join("dana@x", "Dana");

  await phone.sees("Start your first task");
  await phone.start("website: design");
  await laptop.sees(/website: design\s+0:00:\d\d/);
  await laptop.start("meeting");
  await phone.sees(/meeting\s+0:00:\d\d/);

  await dana.start("her task");
  await phone.sees("Showing");
  // it did not stop the timer of Sam
  await phone.sees(/meeting\s+0:00:\d\d/);
  await phone.page.select("select", "dana@x");
  await phone.click("Entries");
  await phone.sees("her task");
  // looking at someone else's entries does not change them
  const canEdit = await phone.page.evaluate(() =>
    [...document.querySelectorAll("button")].some(
      (b) => b.textContent!.includes("her task") && !b.disabled,
    ),
  );
  expect(canEdit).toBe(false);
  await phone.click("Track");
  await phone.click("Back to my own time");
  await phone.sees(/meeting\s+0:00:\d\d/);
  // someone else does not have the same projects
  await phone.click("Statistics");
  await phone.click("Projects");
  await phone.click("website");
  await phone.sees("All › website");
  await phone.page.select("select", "dana@x");
  await phone.sees("her task");
  expect(await phone.text()).not.toContain("All ›");
});

test("very long names fit on the screen", async () => {
  const long = "Rindfleischetikettierungsueberwachungsaufgabengesetz".repeat(2);
  const phone = await chat.join("sam@x", long);
  const other = await chat.join("dana@x", `${long} ${long}`);
  await other.start("her task");
  await phone.import([
    entry("1", `${long}: ${long}`, 5, 2),
    entry("2", long, 4, 2),
  ]);
  const fits = async () =>
    expect(
      await phone.page.evaluate(() =>
        [...document.querySelectorAll("#root *")]
          .filter((e) => !e.closest(".overflow-x-auto, svg"))
          .filter((e) => e.getBoundingClientRect().right > innerWidth + 1)
          .map((e) => e.outerHTML.slice(0, 200)),
      ),
    ).toEqual([]);
  await phone.start(long);
  await phone.sees("since");
  await fits();
  await phone.click("Entries");
  await phone.sees("to check");
  await fits();
  await phone.click("fix entry");
  await phone.click("Edit entry");
  await phone.sees("History");
  await fits();
  await phone.click("Statistics");
  for (const section of ["Projects", "Days", "Calendar", "Whole year"])
    await phone.click(section);
  await fits();
  await phone.click(long);
  await phone.sees("Rename");
  await fits();
  await phone.click("More");
  await phone.click("Options");
  await phone.click("Advanced");
  await fits();
});

test("both devices start a task while offline", async () => {
  const phone = await chat.join("sam@x");
  const laptop = await chat.join("sam@x");
  await phone.start("before");
  await laptop.sees("before");

  phone.offline = laptop.offline = true;
  await phone.start("on the phone");
  await laptop.start("on the laptop");
  await laptop.start("on the laptop again");
  await laptop.sees(/laptop again\s+0:00:\d\d/);
  phone.goOnline();
  laptop.goOnline();

  for (const device of [phone, laptop]) {
    await device.click("Entries");
    await device.sees("on the phone");
    await device.sees("on the laptop again");
    await device.sees("to check");
  }
  await expect.poll(() => still(phone)).toBe(await still(laptop));

  const before = await still(laptop);
  await laptop.open();
  await laptop.click("Entries");
  await laptop.sees("on the laptop again");
  await expect.poll(() => still(laptop)).toBe(before);
});

test("a timer that was forgotten over night", async () => {
  const phone = await chat.join("sam@x");
  await phone.import([entry("1", "night shift", 13.5)]);
  await phone.click("Track");
  await phone.sees(/night shift\s+13:3\d:\d\d/);
  await phone.click("Forgot to stop?");
  await phone.sees("When did you stop?");
  await phone.page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent!.includes("4 h 00 min"))!
      .click(),
  );
  await phone.sees("Continue");
  await phone.sees("Today");
  await phone.click("Entries");
  await phone.sees(/night shift[\s\S]*4\sh/);
});

test("asking when a new timer stopped does not go to the time field", async () => {
  const phone = await chat.join("sam@x");
  // too short for any of the suggested times
  await phone.start("just started");
  await phone.click("Forgot to stop?");
  await phone.sees("When did you stop?");
  // iPhones open the date picker as soon as the field gets the focus
  await expect
    .poll(() => phone.page.evaluate(() => document.activeElement?.textContent))
    .toBe("When did you stop?");
});

test("problems are fixed with one tap", async () => {
  const phone = await chat.join("sam@x");
  await phone.import([
    entry("1", "outer", 9, 4),
    entry("2", "inner", 7, 1),
    entry("3", "long", 40, 14),
  ]);
  await phone.click("Entries");
  await phone.sees("2 things to check");
  await phone.click("fix entry");
  await phone.click("It really took");
  await phone.sees("1 thing to check");
  await phone.click("fix entry");
  await phone.click('Split "outer" around "inner"');
  await expect.poll(() => phone.text()).not.toMatch(/to check/);
});

test("deleting, restoring and editing an entry", async () => {
  const phone = await chat.join("sam@x");
  const laptop = await chat.join("sam@x");
  await phone.import([entry("a/b: 100%", "odd id", 5, 1)]);
  await phone.click("Entries");
  await phone.click("odd id");
  await phone.click("Delete");
  await phone.click("Delete entry");
  await laptop.click("Entries");
  await laptop.sees("No entries yet");
  await laptop.click("menu");
  await laptop.click("Show deleted");
  await laptop.click("odd id");
  await laptop.click("Restore");
  await phone.click("Entries");
  await phone.click("odd id");
  await phone.fill('input[name="label"]', "better: name");
  await phone.click("Save changes");
  await phone.sees('renamed to "better: name"');
  await laptop.sees("better: name");
});

test("adding an entry begins where the last one ended", async () => {
  const phone = await chat.join("sam@x");
  await phone.click("Entries");
  await phone.click("menu");
  await phone.click("Add an entry");
  // nothing was tracked today, so it is the last hour
  await phone.sees("Takes 1 h 00 min");
  await phone.fill('input[name="label"]', "phone call");
  await phone.click("Add another one after it");
  await phone.click("Add entry");
  // the next one has no length yet
  await phone.sees("Takes 0 s");
  await phone.fill('input[name="label"]', "no time");
  await phone.click("Add entry");
  await phone.sees("The end must be after the start.");
  await phone.click("Ok");
  await phone.click("Back");
  await phone.sees("phone call");
  expect(await phone.text()).not.toContain("no time");
});

test("a colon alone is not a task", async () => {
  const phone = await chat.join("sam@x");
  await phone.fill('input[aria-label="What are you working on?"]', ":");
  await phone.page.keyboard.press("Enter");
  await phone.sees("Start your first task");
  await phone.start("real task");
  await phone.click("Entries");
  await phone.click("real task");
  await phone.fill('input[name="label"]', " : ");
  await phone.click("Save changes");
  await phone.sees("A task needs a name.");
});

test("the list of entries stays where it was", async () => {
  const phone = await chat.join("sam@x");
  // 60 days with one entry each, two of them overlap
  await phone.import([
    ...Array.from({ length: 60 }, (_, i) =>
      // some take more lines than others
      entry(
        String(i),
        `task ${i}.${i % 3 ? "" : " long".repeat(40)}`,
        i * 24 + 5,
        1,
      ),
    ),
    entry("other", "at the same time", 40 * 24 + 5, 1),
  ]);
  const first = () =>
    phone.page.evaluate(() => {
      const list = document.querySelector(".entries-page-entries")!;
      const top = list.getBoundingClientRect().top + 40;
      return [...list.querySelectorAll(".entries-page-entry")]
        .map((e) => ({
          at: e.getBoundingClientRect().bottom,
          text: e.textContent!,
        }))
        .filter(({ at }) => at > top)
        .sort((a, b) => a.at - b.at)[0]!.text;
    });
  await phone.click("Entries");
  await phone.sees("task 0.");
  await phone.click("1 thing to check");
  await phone.sees("Show all entries");
  await phone.click("1 thing to check");
  // around the ones to check, not at the very first or last entry
  await phone.sees("task 39.");
  await phone.sees("at the same time");
  const before = await first();
  await phone.click("task 39.");
  await phone.sees("Edit entry");
  await phone.click("Back");
  await phone.sees("task 39.");
  await expect.poll(first).toBe(before);
  // the tab goes to the newest one, down to its last button
  await phone.start("now");
  await phone.click("Entries");
  await phone.sees("now");
  await expect
    .poll(() =>
      phone.page.evaluate(() => {
        const list = document.querySelector(".entries-page-entries")!;
        const stop = list.querySelector('[aria-label="stop entry"]');
        return (
          stop &&
          stop.getBoundingClientRect().bottom <=
            list.getBoundingClientRect().bottom
        );
      }),
    )
    .toBe(true);
  // and does not jump back there, also when it is scrolled without a touch
  const top = await phone.page.evaluate(async () => {
    const list = document.querySelector(".entries-page-entries")!;
    list.scrollTop = 1000;
    await new Promise((done) => setTimeout(done, 300));
    return list.scrollTop;
  });
  expect(top).toBeLessThan(1200);
});

test("two devices edit different things about one entry", async () => {
  const phone = await chat.join("sam@x");
  const laptop = await chat.join("sam@x");
  await phone.import([entry("1", "old name", 5, 1)]);
  await laptop.click("Entries");
  await laptop.click("old name");
  await phone.click("Entries");
  await phone.click("old name");
  await phone.fill('input[name="label"]', "new name");
  await phone.click("Save changes");
  await laptop.sees('renamed to "new name"');
  // its form still has the old name
  await laptop.click("Break (not counted)");
  await laptop.click("Save changes");
  await phone.sees("marked as a break");
  expect(await phone.text()).not.toContain('renamed to "old name"');
});

test("naming tasks afterwards", async () => {
  const phone = await chat.join("sam@x");
  const laptop = await chat.join("sam@x");
  await phone.click("More");
  await phone.click("Options");
  await phone.click("Name tasks afterwards");
  await phone.click("Track");
  await laptop.sees("Your day has not started");
  await phone.click("Start day");
  await phone.sees("Unnamed");
  await new Promise((done) => setTimeout(done, 1100));
  await phone.fill('input[aria-label="What did you do?"]', "website: design");
  await phone.click("Save");
  await laptop.sees(/Today[\s\S]+website: design/);
});

test("every view of the statistics", async () => {
  const phone = await chat.join("sam@x");
  await phone.import([
    entry("1", "website: relaunch: build", 30, 2),
    entry("2", "website: hosting", 27, 1),
    entry("3", "core: tests", 25, 1),
    entry("4", "website: relaunch: build", 24 * 400, 3),
  ]);
  await phone.click("Statistics");
  await phone.sees("Whole year");
  // everything is folded up at first, and what was opened stays open
  expect(await phone.page.$$("svg[role]")).toHaveLength(0);
  for (const section of [
    "Projects",
    "Days",
    "Calendar",
    "Time of day",
    "Whole year",
    "Send",
  ])
    await phone.click(section);
  await phone.click("Track");
  await phone.click("Statistics");
  for (const view of [
    "day",
    "week",
    "month",
    "quarter",
    "year",
    "custom",
    "all",
  ]) {
    await phone.choose("period", view);
    await phone.sees("over 8 h");
    // a day without work has nothing to send
    if (view !== "day") await phone.sees("Spreadsheet");
  }
  await phone.choose("period", "year");
  await phone.click("Picture");
  await expect.poll(() => phone.files.length).toBe(1);
  const { name, data } = phone.files[0]!;
  expect(name).toMatch(/\.png$/);
  expect(data.subarray(1, 4).toString()).toBe("PNG");
  expect(data.readUInt32BE(16)).toBe(1080);
  await phone.choose("period", "all");
  await phone.sees("7 h 00 min");

  await phone.click("website");
  await phone.sees("All › website");
  await phone.sees("6 h 00 min");
  await phone.click("Rename");
  await phone.fill('input[aria-label="new name"]', "site");
  await phone.page.keyboard.press("Enter");
  await phone.sees("All › site");
  await phone.click("relaunch");
  await phone.sees("All › site › relaunch");
  await phone.page.goBack();
  await phone.sees("6 h 00 min");
});

test("a move to another chat with a backup", async () => {
  const phone = await chat.join("sam@x");
  await phone.import([
    entry("1", "garden: weeds", 40, 14),
    entry("2", "garden: hedge", 5, 1),
  ]);
  await phone.click("Entries");
  await phone.click("fix entry");
  await phone.click("It really took");
  await phone.click("Statistics");
  await phone.choose("period", "month");
  await phone.click("Goal");
  await phone.click("Set a monthly goal");
  await phone.fill('input[name="hours"]', "30");
  await phone.click("Save");
  await phone.sees("Goal: 30 h");
  await phone.choose("period", "all");
  await phone.sees(/(over|under) your goal of 30 h per month/);
  await phone.click("More");
  await phone.click("Backup");
  await phone.click("Export Backup");
  await phone.click("Export Spreadsheet");
  await expect.poll(() => phone.files.length).toBe(2);
  await phone.click("Export CSV");
  await expect.poll(() => phone.files.length).toBe(3);
  const [backup, ods, csv] = phone.files;
  expect(ods!.data.subarray(0, 2).toString()).toBe("PK");
  expect(csv!.data.toString()).toContain("garden: weeds");

  const other = await Chat.open();
  try {
    const next = await other.join("sam@y");
    await next.importFile(backup!.data.toString());
    await next.click("Entries");
    await next.sees("garden: weeds");
    expect(await next.text()).not.toMatch(/to check/);
    await next.click("Statistics");
    await next.choose("period", "month");
    await next.sees(/Goal\s+\d+% of 30 h/);
    expect(next.errors).toEqual([]);
  } finally {
    await other.close();
  }
});

test("two accounts of one person", async () => {
  const home = await chat.join("sam@x", "Sam");
  const work = await chat.join("sam@work", "Sam at work");
  await home.start("private task");
  await work.start("work task");
  await work.click("More");
  await work.click("Options");
  await work.click("Advanced: my other accounts");
  await work.choose("account", "sam@x");
  await work.click("This is also me");
  await work.sees("has to confirm");
  await home.click("More");
  await home.click("Options");
  await home.click("Confirm");
  await work.sees("is linked");
  await work.click("Entries");
  await work.sees("private task");
  expect(await work.text()).not.toContain("Showing");
});

test("the app stays in the space above the keyboard", async () => {
  const phone = await chat.join("sam@x");
  await phone.import(
    Array.from({ length: 30 }, (_, i) => entry(`${i}`, `task ${i}`, 40 + i, 1)),
  );
  await phone.click("Track");
  await phone.start("running");
  await phone.sees(/running\s+0:00:\d\d/);

  // Chrome shows no keyboard here, so this is what an iPhone would report.
  const keyboard = (height: number) =>
    phone.page.evaluate((height) => {
      const viewport = window.visualViewport!;
      Object.defineProperty(viewport, "height", {
        configurable: true,
        get: () => window.innerHeight - height,
      });
      viewport.dispatchEvent(new Event("resize"));
    }, height);
  const bottomOf = (selector: string) =>
    phone.page.evaluate(
      (s) => document.querySelector(s)!.getBoundingClientRect().bottom,
      selector,
    );
  const input = 'input[aria-label="What are you working on?"]';

  expect(await bottomOf(".btm-nav")).toBe(760);
  await phone.page.focus(input);
  await keyboard(330);
  expect(await bottomOf(".btm-nav")).toBe(430);
  expect(await bottomOf(input)).toBeLessThan(430 - 64);
  await keyboard(0);
  expect(await bottomOf(".btm-nav")).toBe(760);

  // a dialog also fits
  await phone.click("Forgot to stop?");
  await phone.sees("When did you stop?");
  await keyboard(330);
  expect(await bottomOf('[role="dialog"] .overflow-y-auto')).toBe(430);
  await keyboard(0);
  expect(await bottomOf('[role="dialog"] .overflow-y-auto')).toBe(760);
});

test("swiping goes to another period", async () => {
  const phone = await chat.join("sam@x");
  await phone.import([entry("1", "website", 5, 1), entry("2", "old", 9000, 1)]);
  await phone.click("Statistics");
  await phone.choose("period", "year");
  const year = new Date().getFullYear();
  await phone.sees(`${year}`);

  const cdp = await phone.page.createCDPSession();
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const swipe = async (from: [number, number], to: [number, number]) => {
    const touch = (type: "touchStart" | "touchMove", x: number, y: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y }] });
    await touch("touchStart", ...from);
    for (let i = 1; i <= 5; i++)
      await touch(
        "touchMove",
        from[0] + ((to[0] - from[0]) * i) / 5,
        from[1] + ((to[1] - from[1]) * i) / 5,
      );
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
  };
  const shown = () =>
    phone.page.evaluate(
      () =>
        document
          .querySelector('button[aria-label="earlier"]')!
          .nextElementSibling!.querySelector("label")!.firstChild!.textContent,
    );

  // there is nothing after today
  await swipe([300, 120], [100, 125]);
  expect(await shown()).toBe(`${year}`);
  await swipe([100, 120], [300, 125]);
  await expect.poll(shown).toBe(`${year - 1}`);
  // scrolling down, a short move, and one from the edge of the screen
  await swipe([200, 400], [110, 200]);
  await swipe([200, 120], [160, 120]);
  await swipe([5, 120], [200, 120]);
  expect(await shown()).toBe(`${year - 1}`);
  await swipe([300, 120], [100, 125]);
  await expect.poll(shown).toBe(`${year}`);

  // the days of a year have their own scrolling
  await phone.click("Whole year");
  const box = await phone.page.evaluate(() => {
    const heatmap = document.querySelector(".overflow-x-auto")!;
    heatmap.scrollIntoView({ block: "center" });
    const { top, height } = heatmap.getBoundingClientRect();
    return { y: top + height / 2, scrolls: heatmap.scrollWidth > 390 };
  });
  expect(box.scrolls).toBe(true);
  await swipe([100, box.y], [300, box.y]);
  await new Promise((done) => setTimeout(done, 300));
  expect(await shown()).toBe(`${year}`);
});
