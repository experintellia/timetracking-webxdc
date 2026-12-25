// Writes an OpenDocument spreadsheet: a zip with three small files.
import { clock, countedRows, type Row } from "./rows";
import { isIn, levels } from "./stats";
import { dayOf, pad } from "./time";
import { zip } from "./zip";

const escape = (s: string) =>
  s
    // not allowed in XML, not even escaped
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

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

/**
 * The content of the spreadsheet. One sheet with the entries of one person, or of one of their projects, and one with the totals per project,
 * which follow when rows are edited or removed.
 *
 * Shared time counts once, as in the app. For that, the rows show what is left
 * of an overlapped entry, and a note shows its real times. An entry with another
 * one inside it gets two rows.
 */
export function odsContent(entries: Row[], project = ""): string {
  const rows = countedRows(entries, project);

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

  return (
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
            sum(work.filter((r) => isIn(r.label, p))),
          ),
        ),
      )
      .join("") +
    row(
      text("Total, each entry once", "b"),
      duration(`of:=SUMPRODUCT(${time})`, sum(work), "db"),
    ) +
    `</table:table></office:spreadsheet></office:body></office:document-content>`
  );
}

/** The file, see `odsContent`. */
export function writeOds(entries: Row[], project = ""): Promise<Uint8Array> {
  const type = "application/vnd.oasis.opendocument.spreadsheet";
  return zip([
    ["mimetype", type],
    ["content.xml", odsContent(entries, project)],
    [
      "META-INF/manifest.xml",
      `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest ${namespaces([["manifest", "manifest:1.0"]])} manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="${type}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
    ],
  ]);
}
