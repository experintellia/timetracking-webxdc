// Writes an OpenDocument spreadsheet: an uncompressed zip with three small files.
import { countOnce, dayOf } from "./time";

export type Row = {
  id: string;
  label: string;
  start: number;
  end: number;
  isBreak: boolean;
};

const encoder = new TextEncoder();

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes: Uint8Array): number {
  let c = ~0;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8);
  return ~c >>> 0;
}

/** fields: [offset, width in bytes, value] */
function record(size: number, fields: [number, 2 | 4, number][]): Uint8Array {
  const view = new DataView(new ArrayBuffer(size));
  for (const [at, width, value] of fields)
    if (width === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
  return new Uint8Array(view.buffer);
}

function zip(files: [name: string, text: string][]): Uint8Array {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const [path, text] of files) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    const crc = crc32(data);
    // the same fields follow each other in both headers
    const shared = (at: number): [number, 2 | 4, number][] => [
      [at, 2, 0x800], // names are UTF-8
      [at + 6, 2, 33], // 1 January 1980
      [at + 8, 4, crc],
      [at + 12, 4, data.length],
      [at + 16, 4, data.length],
      [at + 20, 2, name.length],
    ];
    parts.push(
      record(30, [[0, 4, 0x04034b50], [4, 2, 20], ...shared(6)]),
      name,
      data,
    );
    directory.push(
      record(46, [
        [0, 4, 0x02014b50],
        [4, 2, 20],
        [6, 2, 20],
        ...shared(8),
        [42, 4, offset],
      ]),
      name,
    );
    offset += 30 + name.length + data.length;
  }
  const end = record(22, [
    [0, 4, 0x06054b50],
    [8, 2, files.length],
    [10, 2, files.length],
    [12, 4, directory.reduce((sum, b) => sum + b.length, 0)],
    [16, 4, offset],
  ]);
  const all = [...parts, ...directory, end];
  const out = new Uint8Array(all.reduce((sum, b) => sum + b.length, 0));
  let at = 0;
  for (const b of all) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, "0");
const escape = (s: string) =>
  s
    // not allowed in XML, not even escaped
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const clock = (time: number) => {
  const d = new Date(time);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const text = (s: string, style = "") =>
  `<table:table-cell${style && ` table:style-name="${style}"`} office:value-type="string"><text:p>${escape(s)}</text:p></table:table-cell>`;
/** "05.250" */
const seconds = (ms: number) => (ms / 1000).toFixed(3).padStart(6, "0");
const dateTime = (time: number) =>
  `<table:table-cell table:style-name="dt" office:value-type="date" office:date-value="${dayOf(time)}T${clock(time)}:${seconds(new Date(time).getSeconds() * 1000 + new Date(time).getMilliseconds())}"/>`;
const duration = (formula: string, ms: number, style = "du") => {
  const minutes = Math.floor(ms / 60_000);
  const value = `PT${pad(Math.floor(minutes / 60))}H${pad(minutes % 60)}M${seconds(ms % 60_000)}S`;
  return `<table:table-cell table:style-name="${style}" table:formula="${escape(formula)}" office:value-type="time" office:time-value="${value}"/>`;
};
/** Minutes that the clocks were changed by between two times, negative in spring. */
const clockChange = (start: number, end: number) =>
  new Date(end).getTimezoneOffset() - new Date(start).getTimezoneOffset();
const row = (...cells: string[]) =>
  `<table:table-row>${cells.join("")}</table:table-row>`;
const part = (name: string) => `<number:${name} number:style="long"/>`;
const literal = (s: string) => `<number:text>${s}</number:text>`;
const namespaces = (list: [string, string][]) =>
  list
    .map(
      ([prefix, name]) =>
        `xmlns:${prefix}="urn:oasis:names:tc:opendocument:xmlns:${name}"`,
    )
    .join(" ");

/** Every level of "project: sub-project: task". */
const levels = (label: string) =>
  label.split(": ").map((_, i, parts) => parts.slice(0, i + 1).join(": "));

/**
 * One sheet with the entries of one person and one with the totals per project,
 * which follow when rows are edited or removed.
 *
 * Shared time counts once, as in the app. For that, the rows show what is left
 * of an overlapped entry, and a note shows its real times. An entry with another
 * one inside it gets two rows.
 */
export function writeOds(entries: Row[]): Uint8Array {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const pieces = countOnce(entries);
  const counted = new Set(pieces.map((p) => p.id));
  const rows = [
    ...pieces,
    // completely covered by others: still listed, with no time
    ...entries
      .filter((e) => !counted.has(e.id))
      .map((e) => ({ id: e.id, start: e.start, end: e.start })),
  ]
    .sort((a, b) => a.start - b.start)
    .map((p) => {
      const e = byId.get(p.id)!;
      const changed = p.start !== e.start || p.end !== e.end;
      const day = dayOf(e.end) === dayOf(e.start) ? "" : dayOf(e.end) + " ";
      return {
        ...p,
        label: e.label,
        isBreak: e.isBreak,
        // a spreadsheet only knows the time on the clock
        shift: clockChange(p.start, p.end),
        note: [
          changed &&
            `Overlap! Entered as ${clock(e.start)} to ${day}${clock(e.end)}`,
          clockChange(p.start, p.end) && "The clocks changed",
        ]
          .filter(Boolean)
          .join(". "),
      };
    });

  const work = rows.filter((r) => !r.isBreak);
  const sum = (list: typeof rows) =>
    list.reduce((total, r) => total + r.end - r.start, 0);
  const projects = [...new Set(work.flatMap((r) => levels(r.label)))].sort();

  const last = rows.length + 1;
  const range = (column: string) =>
    `[$Entries.$${column}$2:.$${column}$${last}]`;
  const time = `(${range("E")}<>"yes")*${range("D")}`;
  // exact comparison: SUMIFS would ignore case and read ">5" or "a*" as conditions
  const belongsTo = (cell: string) =>
    `(EXACT(${range("A")};${cell})+EXACT(LEFT(${range("A")};LEN(${cell})+2);${cell}&": "))`;

  const cellStyle = (name: string, data: string, bold = false) =>
    `<style:style style:name="${name}" style:family="table-cell"${data && ` style:data-style-name="${data}"`}>${bold ? '<style:text-properties fo:font-weight="bold"/>' : ""}</style:style>`;
  const widths = [6, 4.2, 4.2, 2.6, 2, 8];
  const columnStyles = widths
    .map(
      (w, i) =>
        `<style:style style:name="c${i}" style:family="table-column"><style:table-column-properties style:column-width="${w}cm"/></style:style>`,
    )
    .join("");
  const column = (i: number) =>
    `<table:table-column table:style-name="c${i}"/>`;
  const heading = (...names: string[]) =>
    row(...names.map((n) => text(n, "b")));

  const content =
    `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${namespaces(
      [
        ["office", "office:1.0"],
        ["table", "table:1.0"],
        ["text", "text:1.0"],
        ["style", "style:1.0"],
        ["number", "datastyle:1.0"],
        ["fo", "xsl-fo-compatible:1.0"],
        ["of", "of:1.2"],
      ],
    )} office:version="1.2"><office:automatic-styles>` +
    `<number:date-style style:name="nd">${part("year")}${literal("-")}${part("month")}${literal("-")}${part("day")}${literal(" ")}${part("hours")}${literal(":")}${part("minutes")}</number:date-style>` +
    `<number:time-style style:name="nt" number:truncate-on-overflow="false">${part("hours")}${literal(":")}${part("minutes")}</number:time-style>` +
    `${cellStyle("dt", "nd")}${cellStyle("du", "nt")}${cellStyle("db", "nt", true)}${cellStyle("b", "", true)}${columnStyles}` +
    `</office:automatic-styles><office:body><office:spreadsheet>` +
    `<table:table table:name="Entries">${widths.map((_, i) => column(i)).join("")}` +
    heading("Task", "Start", "End", "Time", "Break", "Note") +
    rows
      .map((r, i) =>
        row(
          text(r.label),
          dateTime(r.start),
          dateTime(r.end),
          duration(
            `of:=[.C${i + 2}]-[.B${i + 2}]${r.shift ? `${r.shift < 0 ? "-" : "+"}${Math.abs(r.shift)}/1440` : ""}`,
            r.end - r.start,
          ),
          text(r.isBreak ? "yes" : ""),
          text(r.note),
        ),
      )
      .join("") +
    `</table:table><table:table table:name="Totals">${column(0)}${column(3)}` +
    heading("Project or task", "Time") +
    projects
      .map((p, i) =>
        row(
          text(p),
          duration(
            `of:=SUMPRODUCT(${belongsTo(`[.A${i + 2}]`)}*${time})`,
            sum(
              work.filter((r) => r.label === p || r.label.startsWith(p + ": ")),
            ),
          ),
        ),
      )
      .join("") +
    row(
      text("Total, each entry once", "b"),
      duration(`of:=SUMPRODUCT(${time})`, sum(work), "db"),
    ) +
    `</table:table></office:spreadsheet></office:body></office:document-content>`;

  const type = "application/vnd.oasis.opendocument.spreadsheet";
  return zip([
    ["mimetype", type],
    ["content.xml", content],
    [
      "META-INF/manifest.xml",
      `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest ${namespaces([["manifest", "manifest:1.0"]])} manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="${type}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
    ],
  ]);
}
