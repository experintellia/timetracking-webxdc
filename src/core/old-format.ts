// Updates of the original timetracking-webxdc app, and backups, whose format is the same.
import type { SyncCore } from "./core";
import type { Fields } from "./format";
import { isSetting, type BackupEntry } from "./tracker";

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

function readEntry(x: unknown): BackupEntry | undefined {
  if (
    !isObject(x) ||
    typeof x.id !== "string" ||
    typeof x.label !== "string" ||
    !Number.isFinite(x.start)
  )
    return;
  return {
    id: x.id,
    label: x.label,
    start: x.start as number,
    ...(Number.isFinite(x.end) && { end: x.end as number }),
    isBreak: x.is_break === true,
    ...(Number.isFinite(x.confirmed) && { confirmed: x.confirmed as number }),
  };
}

/** The old app ends entries here when it exports a single month. */
const isEndOfMonth = (time: number) =>
  new Date(time + 1).getDate() === 1 &&
  time + 1 === new Date(time + 1).setHours(0, 0, 0, 0);

/**
 * Reads one or more backup files (`format_version` 1). The old app cuts entries
 * when it exports single months. Parts are joined again, and an entry whose
 * other part is not there has no end, so that it is reported instead of counting
 * a time nobody entered.
 */
export function readBackups(files: string[]): {
  entries: BackupEntry[];
  /** of the person, which the original app does not write */
  settings: Fields;
  /** entries that could not be read */
  broken: number;
} {
  const found = new Map<string, BackupEntry>();
  const settings: Fields = {};
  let broken = 0;
  for (const text of files) {
    const data: unknown = JSON.parse(text);
    if (
      !isObject(data) ||
      typeof data.format_version !== "number" ||
      !Array.isArray(data.content)
    )
      throw new Error("This is not a backup of the time tracking app.");
    if (data.format_version > 1)
      throw new Error("This backup comes from a newer version of the app.");
    if (isObject(data.settings))
      for (const [field, value] of Object.entries(data.settings))
        if (
          isSetting(field) &&
          ["string", "number", "boolean"].includes(typeof value)
        )
          settings[field] = value as Fields[string];
    for (const x of data.content) {
      const e = readEntry(x);
      if (!e) {
        broken++;
        continue;
      }
      if (isObject(x) && x.deleted) continue;
      const other = found.get(e.id);
      if (other) {
        e.start = Math.min(e.start, other.start);
        if (e.end !== undefined && other.end !== undefined)
          e.end = Math.max(e.end, other.end);
        else delete e.end;
      }
      found.set(e.id, e);
    }
  }
  const entries = [...found.values()];
  for (const e of entries)
    if (e.end !== undefined && isEndOfMonth(e.end)) delete e.end;
  return { entries, settings, broken };
}

/** Applies an update of the old app, in case its chat is kept. Creating something loses against any edit. */
export function readOldUpdate(core: SyncCore, payload: unknown) {
  if (!isObject(payload) || !isObject(payload.action)) return;
  const { action: a, action_ts: stamp, user } = payload;
  if (typeof stamp !== "number" || typeof user !== "string") return;
  const put = (id: unknown, fields: Record<string, unknown>, at: number) => {
    if (typeof id !== "string") return;
    const usable = Object.entries(fields).filter(([, v]) =>
      ["string", "number", "boolean"].includes(typeof v),
    );
    core.merge("e:" + id, Object.fromEntries(usable) as Fields, at, "");
  };
  switch (a.type) {
    case "SE":
      return put(a.id, { label: a.label, start: a.ts, owner: user }, 0);
    case "CE":
      return put(
        a.id,
        {
          label: a.label,
          start: a.start,
          end: a.end,
          isBreak: a.is_break,
          owner: user,
        },
        0,
      );
    case "EE":
      return put(a.id, { end: a.ts, isBreak: a.is_break || undefined }, stamp);
    case "ME":
      return put(
        a.id,
        {
          label: a.new_label,
          start: a.new_start,
          end: a.new_end,
          isBreak: a.new_is_break,
        },
        stamp,
      );
    case "DEL":
      return put(a.id, { deleted: true }, stamp);
    case "I":
      if (Array.isArray(a.entries))
        for (const x of a.entries) {
          const e = readEntry(x);
          if (e) put(e.id, { ...e, id: undefined, owner: user }, 0);
        }
      return;
    case "SDT":
      if (typeof a.title === "string")
        core.merge("chat", { title: a.title }, stamp, "");
  }
}
