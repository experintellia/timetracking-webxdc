import { afterEach, expect, test } from "vitest";
import { writeCsv } from "../csv";
import { writeOds } from "../ods";
import type { Row } from "../rows";
import { clockTime } from "../time";
import { HOUR, T0 } from "./helpers";

const entry = (
  label: string,
  from: number,
  to: number,
  isBreak = false,
): Row => ({
  id: `${label} ${from}`,
  label,
  start: T0 + from * HOUR,
  end: T0 + to * HOUR,
  isBreak,
});
/** The files are stored uncompressed, so the XML can be read directly. */
const xml = (rows: Row[]) => new TextDecoder().decode(writeOds(rows));
const totals = (rows: Row[]) =>
  Object.fromEntries(
    [
      ...xml(rows)
        .split('table:name="Totals"')[1]!
        .matchAll(
          /<text:p>([^<]*)<\/text:p><\/table:table-cell><[^>]*time-value="PT(\d+)H(\d+)M/g,
        ),
    ].map(([, name, h, m]) => [name, Number(h) + Number(m) / 60]),
  );

test("projects include what is below them, and names are compared exactly", () => {
  const rows = [
    entry("Meeting", 0, 1),
    entry("meeting", 1, 2),
    entry("core: tests", 2, 4),
    entry("core: tests: unit", 4, 5),
    entry("corex: y", 5, 6),
    entry("lunch", 6, 7, true),
  ];
  expect(totals(rows)).toEqual({
    Meeting: 1,
    meeting: 1,
    core: 3,
    "core: tests": 3,
    "core: tests: unit": 1,
    corex: 1,
    "corex: y": 1,
    "Total, each entry once": 6,
  });
});

test("an entry around another one gets two rows and a note", () => {
  const text = xml([entry("outer", 0, 4), entry("inner", 1, 2)]);
  expect(text.match(/<text:p>outer<\/text:p>/g)).toHaveLength(2 + 1);
  expect(text.match(/Overlap! Entered as/g)).toHaveLength(2);
  expect(totals([entry("outer", 0, 4), entry("inner", 1, 2)])).toEqual({
    inner: 1,
    outer: 3,
    "Total, each entry once": 4,
  });
});

test("a covered entry is still listed", () => {
  const rows = [entry("covered", 0, 1), entry("x", 0, 1)];
  expect(xml(rows)).toContain("<text:p>covered</text:p>");
  expect(totals(rows)["Total, each entry once"]).toBe(1);
});

test("special characters are escaped", () => {
  const text = xml([entry('R&D <"x">\u0001 \u{1F600}', 0, 1)]);
  expect(text).toContain("R&#38;D &#60;&#34;x&#34;&#62; \u{1F600}");
});

const zone = process.env.TZ;
afterEach(() => {
  process.env.TZ = zone;
});

test.each([
  ["spring", "2026-03-28", "2026-03-29", 5, "-60/1440"],
  ["autumn", "2026-10-24", "2026-10-25", 7, "+60/1440"],
])(
  "a night when the clocks change in %s has its real length",
  (_, day, next, hours, correction) => {
    process.env.TZ = "Europe/Berlin";
    const start = clockTime(day, 23, 0);
    const end = clockTime(next, 5, 0);
    const text = xml([{ id: "a", label: "night", start, end, isBreak: false }]);
    expect(text).toContain(
      `[.C2]-[.B2]${correction}" office:value-type="time" office:time-value="PT0${hours}H00M`,
    );
    expect(text).toContain("The clocks changed");
  },
);

test("CSV has the same rows, and text cannot break or run anything", () => {
  process.env.TZ = "Europe/Berlin";
  const csv = writeCsv([
    entry("outer", 0, 4),
    entry('a, "b"\nc', 1, 2.5),
    entry("=1+1", 5, 30),
    entry("lunch", 30, 31, true),
  ]);
  expect(csv.split("\r\n")).toEqual([
    "\uFEFFTask,Start,End,Time,Break,Note",
    "outer,2026-12-24 10:00:00,2026-12-24 11:00:00,1:00:00,,Overlap! Entered as 10:00 to 14:00",
    '"a, ""b""\nc",2026-12-24 11:00:00,2026-12-24 12:30:00,1:30:00,,',
    "outer,2026-12-24 12:30:00,2026-12-24 14:00:00,1:30:00,,Overlap! Entered as 10:00 to 14:00",
    "'=1+1,2026-12-24 15:00:00,2026-12-25 16:00:00,25:00:00,,",
    "lunch,2026-12-25 16:00:00,2026-12-25 17:00:00,1:00:00,yes,",
    "",
  ]);
});

test("the export of one project leaves out time that counts for another", () => {
  const rows = [
    entry("website: build", 0, 3),
    entry("mail", 1, 2),
    entry("website", 3, 4),
    entry("website: pause", 4, 5, true),
  ];
  const text = new TextDecoder().decode(writeOds(rows, "website"));
  expect(text).not.toContain("mail");
  expect(text).not.toContain("pause");
  expect(writeCsv(rows, "website").match(/\r\n/g)).toHaveLength(1 + 3);
  expect(text).toMatch(/Total, each entry once.*?time-value="PT03H00M/);
});
