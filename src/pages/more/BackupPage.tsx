import { DateTime } from "luxon";
import { useEffect, useRef, useState } from "react";
import { readBackups } from "../../core";
import { getSettings, getSpans, importEntries, useStore } from "../../store";
import { getEntriesTouchingTimeframe } from "../../entryMaths";
import {
  export_own_format,
  export_table,
  export_to_simons_bot_format,
  import_from_simons_bot_format,
} from "../../imex";
import { useNavigate } from "react-router-dom";
import { isWebsite } from "../../util";
import { AlertDialog } from "../../components/AlertDialog";

export function BackupPage() {
  const navigate = useNavigate();
  const devModeActive = localStorage.getItem("devmode") === "true" || false;

  const monthsWithEntries = useStore((s) => s.monthsWithEntries);
  const exportDisabled = useStore((s) => s.entries.every((e) => e.deleted));

  const people = useStore((s) => s.people);
  const person = useStore((s) => s.person);
  const isMe = useStore((s) => s.isMe);
  const [importOwner, setImportOwner] = useState(people[0].id);
  const [message, setMessage] = useState<string | null>(null);

  const importFiles = async (format: "BotFormat" | "AppFormat") => {
    const files = await window.webxdc.importFiles({
      extensions: [".json"],
      mimeTypes: ["text/json"],
      multiple: true,
    });
    if (files.length === 0) return;
    try {
      const texts = await Promise.all(files.map((file) => file.text()));
      // IDEA: check/guess format, then we'd only need one button
      const { entries, broken, settings } =
        format === "AppFormat"
          ? readBackups(texts)
          : {
              entries: texts.flatMap((text) =>
                import_from_simons_bot_format(JSON.parse(text)),
              ),
              broken: 0,
              settings: {},
            };
      const { added, completed, skipped } = importEntries(
        entries,
        importOwner,
        settings,
      );
      setMessage(
        [
          `Imported ${added} entries.`,
          completed && `${completed} got a missing start or end.`,
          skipped && `${skipped} were already here.`,
          broken && `${broken} could not be read.`,
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (error) {
      console.error("import error", error);
      setMessage(
        `Nothing was imported. ${error instanceof Error ? error.message : error}`,
      );
    }
  };

  type exportRange = { label: string; range: string | "All" };
  const [exportRanges, setExportRanges] = useState<exportRange[]>([]);
  const rangeSelection = useRef<HTMLSelectElement | null>(null);

  useEffect(() => {
    // get all availible months
    const ranges = monthsWithEntries
      .map((e) => {
        const month = DateTime.fromObject(e);
        const start = DateTime.fromObject(e).startOf("month");
        const end = DateTime.fromObject(e).endOf("month");

        return {
          label: `${month.monthLong} ${month.year} (${start.toLocaleString(
            DateTime.DATE_SHORT,
          )} - ${end.toLocaleString(DateTime.DATE_SHORT)})`,
          range: `${start.toMillis()}:${end.toMillis()}`,
        };
      })
      .reverse();

    setExportRanges([{ label: "Everything", range: "All" }, ...ranges]);
  }, [monthsWithEntries]);

  const getRange = (): [start: number, end: number] => {
    const selection = rangeSelection.current?.value;
    if (!selection) {
      throw new Error("no selection");
    }
    if (selection === "All") return [-Infinity, Infinity];
    const [start, end] = selection.split(":").map(Number);
    return [start, end];
  };

  const exportData = (format: "BotFormat" | "AppFormat") => {
    // whole entries, so that importing single months gives the same entries again
    const entries = getEntriesTouchingTimeframe(
      useStore.getState().entries.filter(({ deleted }) => !deleted),
      ...getRange(),
    );
    if (format === "BotFormat") {
      export_to_simons_bot_format(entries);
    } else if (format === "AppFormat") {
      export_own_format(entries, getSettings());
    }
  };

  const exportTable = (format: "ods" | "csv") =>
    export_table(format, getSpans(...getRange()));

  return (
    <div className="flex h-full flex-col">
      <button className="w-full p-2 text-start" onClick={() => navigate(-1)}>
        &lt; Back
      </button>
      <hr />
      <div className="overflow-y-scroll">
        <h1 className="px-2 py-1 text-2xl">Backup</h1>
        <div className="px-2">
          <p>
            Here you can export or import backups of your Time tracking data.
          </p>
          <p>
            {isWebsite
              ? "Your entries are only in this browser, so export a backup now and then. You can also import it in the webxdc app."
              : "This is useful when you want to update to a new version or just a new instance of this xdc app that was posted in another chat."}
          </p>
          <h1 className="py-1 text-xl">Import</h1>
          {people.length > 1 && (
            <label className="label">
              <span className="label-text">Whose entries are they?</span>
              <select
                className="select-bordered select"
                value={importOwner}
                onChange={(ev) => setImportOwner(ev.target.value)}
              >
                {people.map(({ id, name }, i) => (
                  <option key={id} value={id}>
                    {i === 0 ? `${name} (me)` : name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            className="basic-btn"
            onClick={importFiles.bind(null, "AppFormat")}
          >
            Import Backup
          </button>
          {devModeActive && (
            <button
              className="basic-btn"
              onClick={importFiles.bind(null, "BotFormat")}
            >
              Import from simon's bot format
            </button>
          )}
          <h1 className="py-1 text-xl">Export</h1>
          {!isMe && (
            <p>
              This exports the entries of{" "}
              {people.find((p) => p.id === person)?.name}.
            </p>
          )}

          <div className="form-control w-full max-w-xs">
            <label className="label">
              <span className="label-text">
                What should the export include?
              </span>
            </label>
            <select className="select-bordered select" ref={rangeSelection}>
              {exportRanges.map(({ label, range }) => (
                <option key={range} value={range}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <button
            className="basic-btn"
            onClick={exportData.bind(null, "AppFormat")}
            disabled={exportDisabled}
          >
            Export Backup
          </button>
          <button
            className="basic-btn"
            onClick={() => exportTable("ods")}
            disabled={exportDisabled}
          >
            Export Spreadsheet (.ods)
          </button>
          <button
            className="basic-btn"
            onClick={() => exportTable("csv")}
            disabled={exportDisabled}
          >
            Export CSV
          </button>
          {devModeActive && (
            <button
              className="basic-btn"
              onClick={exportData.bind(null, "BotFormat")}
              disabled={exportDisabled}
            >
              Export to simon's bot format
            </button>
          )}
          {exportDisabled && (
            <p>Export is disabled because there are no entries</p>
          )}
          <p>
            A backup holds the entries, goals and settings of one person. The
            history of changes and deleted entries are left out. The spreadsheet
            and the CSV file are for other programs and cannot be imported.
          </p>
        </div>
      </div>
      {message && (
        <AlertDialog onClose={() => setMessage(null)} message={message} />
      )}
    </div>
  );
}
