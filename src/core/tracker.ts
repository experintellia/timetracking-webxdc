import { SyncCore } from "./core";
import type { Fix } from "./fixes";
import type { Fields, Message } from "./format";
import { readOldUpdate } from "./old-format";
import { isIn, renamed } from "./stats";
import { last, overlaps, workDayOf, type Overlap, type Span } from "./time";

export type Entry = {
  id: string;
  label: string;
  start: number;
  end?: number;
  isBreak: boolean;
  deleted: boolean;
  /** webxdc user ID; missing for entries from the old app that nobody claimed */
  owner?: string;
  /** the user said that it really is this long, in ms */
  confirmed?: number;
};

export type NewEntry = Omit<Entry, "id" | "owner" | "deleted" | "confirmed">;

export type BackupEntry = NewEntry & Pick<Entry, "id" | "confirmed">;

export type Issue =
  | { kind: "never-stopped"; id: string }
  | { kind: "ends-before-start"; id: string }
  | { kind: "in-the-future"; id: string }
  /** probably forgotten and stopped much later, as the old app did */
  | { kind: "very-long"; id: string }
  | ({ kind: "overlap" } & Overlap);

export type Person = {
  id: string;
  name: string;
  /** all accounts of this person, including `id` */
  accounts: string[];
};

export type ImportResult = {
  messages: Message[];
  added: number;
  /** already here, but without the start or end that this backup has */
  completed: number;
  /** already here, including deleted ones, which stay deleted */
  skipped: number;
};

/** Fields of a person that belong in a backup. */
export const isSetting = (field: string) => /^(set|goal):/.test(field);

/** Clocks are rarely exact, so a start slightly in the future is fine. */
const CLOCK_TOLERANCE = 5 * 60_000;

/** Nobody works on one task for this long without a break. */
export const VERY_LONG = 12 * 60 * 60_000;

const isStartOfMonth = (time: number) =>
  new Date(time).getDate() === 1 &&
  time === new Date(time).setHours(0, 0, 0, 0);

const randomPart = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
    b.toString(36).padStart(2, "0"),
  ).join("");

/**
 * The rules of time tracking on top of the sync core. Methods that change
 * something return the updates to send, which are already applied here.
 */
export class Tracker {
  constructor(
    readonly core: SyncCore,
    private user: string,
  ) {}

  receive(payload: unknown, now: number) {
    if (!this.core.receive(payload, now)) readOldUpdate(this.core, payload);
  }

  // ---- reading -----------------------------------------------------------------

  entry(id: string): Entry | undefined {
    const e = this.core.get("e:" + id);
    // an edit can arrive before the start; the entry appears once it is complete
    if (typeof e.start !== "number" || typeof e.label !== "string") return;
    return {
      id,
      label: e.label,
      start: e.start,
      ...(typeof e.end === "number" && { end: e.end }),
      isBreak: e.isBreak === true,
      deleted: e.deleted === true,
      ...(typeof e.owner === "string" && { owner: e.owner }),
      ...(typeof e.confirmed === "number" && { confirmed: e.confirmed }),
    };
  }

  private cache = { revision: -1, entries: [] as Entry[] };

  /** All entries by start time. Deleted ones are included and marked. */
  entries(): readonly Entry[] {
    const { revision } = this.core;
    if (this.cache.revision !== revision)
      this.cache = { revision, entries: this.readEntries() };
    return this.cache.entries;
  }

  private readEntries(): Entry[] {
    return this.core
      .keys()
      .filter((k) => k.startsWith("e:"))
      .map((k) => this.entry(k.slice(2)))
      .filter((e) => e !== undefined)
      .sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
  }

  /** What happened to an entry, oldest first. Imported fields count from the import. */
  history(id: string): { time: number; fields: Fields }[] {
    return this.core
      .history("e:" + id)
      .map(({ t, f }) => ({ time: t, fields: f }));
  }

  /** Entries of one person that are not deleted. */
  entriesOf(user: string): Entry[] {
    const accounts = this.accountsOf(user);
    return this.entries().filter(
      (e) => !e.deleted && e.owner !== undefined && accounts.has(e.owner),
    );
  }

  /**
   * The timer that is running: open, and nothing started after it. An older
   * open entry is one that was never stopped.
   */
  running(user: string, now: number): Entry | undefined {
    const newest = last(
      this.entriesOf(user).filter((e) => e.start <= now + CLOCK_TOLERANCE),
    );
    return newest?.end === undefined ? newest : undefined;
  }

  /** What counts: entries with an end, and the running timer up to now. */
  spans(user: string, now: number): (Span & { isBreak: boolean })[] {
    const running = this.running(user, now);
    return this.entriesOf(user).flatMap((e) => {
      const end = e.end ?? (e.id === running?.id ? now : undefined);
      return end === undefined || end < e.start
        ? []
        : [{ id: e.id, start: e.start, end, isBreak: e.isBreak }];
    });
  }

  /** What the badge on the Entries tab counts. */
  issues(user: string, now: number): Issue[] {
    const running = this.running(user, now);
    const out: Issue[] = [];
    const confirmed = new Map<string, number>();
    for (const { id, start, end, confirmed: length } of this.entriesOf(user)) {
      if (length !== undefined) confirmed.set(id, length);
      if (start > now + CLOCK_TOLERANCE || (end ?? 0) > now + CLOCK_TOLERANCE)
        out.push({ kind: "in-the-future", id });
      else if (end === undefined) {
        if (id !== running?.id) out.push({ kind: "never-stopped", id });
      } else if (end < start) out.push({ kind: "ends-before-start", id });
    }
    const spans = this.spans(user, now);
    const isLong = (s: Span) =>
      s.end - s.start > Math.max(VERY_LONG, confirmed.get(s.id) ?? 0);
    for (const { id } of spans.filter(isLong))
      out.push({ kind: "very-long", id });
    // a very long entry can overlap hundreds of others; fixing it fixes them all
    for (const o of overlaps(spans.filter((s) => !isLong(s))))
      out.push({ kind: "overlap", ...o });
    return out;
  }

  title(): string {
    const { title } = this.core.get("chat");
    return typeof title === "string" ? title : "";
  }

  // ---- changing ------------------------------------------------------------------

  private newId(now: number) {
    return `${now.toString(36)}-${randomPart()}`;
  }

  private edit(id: string, fields: Fields, now: number) {
    return this.core.edit([{ key: "e:" + id, fields }], now);
  }

  /** Starts a task. If one is running, its stop goes out in the same update. */
  start(label: string, now: number): Message[] {
    if (!label) throw new Error("a task needs a name");
    const running = this.running(this.user, now);
    return this.core.edit(
      [
        ...(running
          ? [
              {
                key: "e:" + running.id,
                fields: { end: Math.max(now, running.start) },
              },
            ]
          : []),
        {
          key: "e:" + this.newId(now),
          fields: { label, start: now, owner: this.user },
        },
      ],
      now,
    );
  }

  /** Never ends before the start, which can lie ahead when clocks differ. */
  stop(id: string, end: number, now: number, isBreak = false): Message[] {
    end = Math.max(end, this.entry(id)?.start ?? end);
    return this.edit(id, { end, ...(isBreak && { isBreak }) }, now);
  }

  /**
   * Adds an entry with its times. One that lies inside the running timer, such as
   * a break that was forgotten, interrupts it: the timer ends when the entry
   * starts, and a new one goes on after it. Otherwise it would look as if
   * another task had been started and the timer never stopped. A timer that runs
   * for very long was probably forgotten, so the user has to decide.
   */
  add(entry: NewEntry, now: number): Message[] {
    const { label, start, end = null, isBreak } = entry;
    if (!label) throw new Error("a task needs a name");
    const edits: { key: string; fields: Fields }[] = [
      {
        key: "e:" + this.newId(now),
        fields: { label, start, end, isBreak, owner: this.user },
      },
    ];
    const running = this.running(this.user, now);
    if (
      running &&
      now - running.start <= VERY_LONG &&
      start > running.start &&
      end !== null &&
      end <= now
    )
      edits.push(
        { key: "e:" + running.id, fields: { end: start } },
        {
          key: "e:" + this.newId(now),
          fields: {
            label: running.label,
            start: end,
            isBreak: running.isBreak,
            owner: running.owner ?? this.user,
          },
        },
      );
    return this.core.edit(edits, now);
  }

  /** Changes only the given fields. `end: null` lets the entry run again. */
  change(
    id: string,
    fields: {
      label?: string;
      start?: number;
      end?: number | null;
      isBreak?: boolean;
    },
    now: number,
  ): Message[] {
    if (fields.label === "") throw new Error("a task needs a name");
    return this.edit(id, fields, now);
  }

  /**
   * Renames a project or task in all entries of this user, with everything in it.
   * When the new name exists already, the two become one. Goals move along, but
   * do not replace a goal that is there.
   */
  rename(from: string, to: string, now: number): Message[] {
    if (!from || !to) throw new Error("a task needs a name");
    if (from === to) return [];
    const accounts = this.accountsOf(this.user);
    const edits = this.entries()
      // deleted ones too, so that they fit when they are restored
      .filter((e) => e.owner !== undefined && accounts.has(e.owner))
      .filter((e) => isIn(e.label, from))
      .map((e) => ({
        key: "e:" + e.id,
        fields: { label: renamed(e.label, from, to) } as Fields,
      }));

    const goals = this.goals(this.user);
    const moving = [...goals].filter(([p]) => p !== "" && isIn(p, from));
    const moved: Fields = {};
    for (const [project] of moving) moved["goal:" + project] = 0;
    for (const [project, hours] of moving) {
      const next = renamed(project, from, to);
      if (!goals.has(next) || isIn(next, from)) moved["goal:" + next] = hours;
    }
    if (Object.keys(moved).length)
      edits.push({ key: "p:" + this.user, fields: moved });
    return this.core.edit(edits, now);
  }

  delete(id: string, now: number): Message[] {
    return this.edit(id, { deleted: true }, now);
  }

  restore(id: string, now: number): Message[] {
    return this.edit(id, { deleted: false }, now);
  }

  /** Applies one of the fixes from `fixesFor`, as a single update. */
  fix(fix: Fix, now: number): Message[] {
    const { entry } = fix;
    const key = "e:" + entry.id;
    switch (fix.kind) {
      case "end-at-next":
        return this.edit(entry.id, { end: fix.next.start }, now);
      case "start-after":
        return this.edit(entry.id, { start: fix.previous.end }, now);
      case "swap":
        return this.edit(
          entry.id,
          { start: fix.entry.end, end: entry.start },
          now,
        );
      case "accept":
        return this.edit(
          entry.id,
          { confirmed: fix.entry.end - entry.start },
          now,
        );
      case "split": {
        const { label, isBreak, owner, end } = entry;
        return this.core.edit(
          [
            { key, fields: { end: fix.inner.start } },
            {
              key: "e:" + this.newId(now),
              fields: {
                label,
                start: fix.inner.end,
                end: end ?? null,
                isBreak,
                owner: owner ?? this.user,
              },
            },
          ],
          now,
        );
      }
    }
  }

  setTitle(title: string, now: number): Message[] {
    return this.core.edit([{ key: "chat", fields: { title } }], now);
  }

  /**
   * Adds entries and settings from a backup for `owner`. They lose against every
   * edit that was made in the app, so importing an old backup never undoes work.
   * The old app cuts entries between months. Their parts are joined, also when
   * the backups of the months are imported one after the other.
   */
  import(
    entries: BackupEntry[],
    owner: string,
    now: number,
    settings: Fields = {},
  ): ImportResult {
    const fresh = entries.filter((e) => !this.entry(e.id));
    const missingParts = entries.flatMap((e) => {
      const fields = this.missingPart(e);
      // a bit later than the import, but earlier than everything the user did
      return fields ? [{ key: "e:" + e.id, fields, stamp: 1 }] : [];
    });
    const known = this.core.get("p:" + owner);
    const newSettings = Object.entries(settings).filter(
      ([field]) => isSetting(field) && known[field] === undefined,
    );
    const messages = this.core.edit(
      [
        ...fresh.map(({ id, label, start, end, isBreak, confirmed }) => ({
          key: "e:" + id,
          fields: {
            label,
            start,
            owner,
            ...(end !== undefined && { end }),
            ...(isBreak && { isBreak }),
            ...(confirmed !== undefined && { confirmed }),
          },
          stamp: 0,
        })),
        ...missingParts,
        ...(newSettings.length
          ? [
              {
                key: "p:" + owner,
                fields: Object.fromEntries(newSettings),
                stamp: 0,
              },
            ]
          : []),
      ],
      now,
    );
    return {
      messages,
      added: fresh.length,
      completed: missingParts.length,
      skipped: entries.length - fresh.length - missingParts.length,
    };
  }

  /** What a backup knows about an entry whose other part was imported before. */
  private missingPart({ id, start, end }: BackupEntry): Fields | undefined {
    const here = this.entry(id);
    if (!here || here.deleted) return;
    // an end that the user removed is null, not undefined
    const isOpen = this.core.get("e:" + id).end === undefined;
    if (isOpen && end !== undefined && end > here.start) return { end };
    if (start < here.start && isStartOfMonth(here.start)) return { start };
  }

  // ---- naming tasks afterwards -----------------------------------------------------

  /** Settings of a person, the same on all their devices. */
  setting(name: string, user = this.user): Fields[string] | undefined {
    for (const account of this.accountsOf(user)) {
      const value = this.core.get("p:" + account)["set:" + name];
      if (value !== undefined) return value;
    }
  }

  /** Settings and goals of a person in the form that a backup keeps. */
  settingsOf(user: string): Fields {
    const out: Fields = {};
    for (const account of [...this.accountsOf(user)].reverse())
      for (const [field, value] of Object.entries(
        this.core.get("p:" + account),
      ))
        if (isSetting(field) && value !== undefined) out[field] = value;
    return out;
  }

  changeSetting(name: string, value: Fields[string], now: number): Message[] {
    return this.core.edit(
      [{ key: "p:" + this.user, fields: { ["set:" + name]: value } }],
      now,
    );
  }

  /** Hours per month by project, "" is for everything. */
  goals(user: string): Map<string, number> {
    const out = new Map<string, number>();
    for (const [field, value] of Object.entries(this.settingsOf(user)))
      if (field.startsWith("goal:") && typeof value === "number" && value > 0)
        out.set(field.slice(5), value);
    return out;
  }

  /** 0 removes the goal. */
  setGoal(project: string, hours: number, now: number): Message[] {
    return this.core.edit(
      [{ key: "p:" + this.user, fields: { ["goal:" + project]: hours } }],
      now,
    );
  }

  /**
   * Since when this user's time has no name yet: the last end or the start of
   * the day, whichever is later. Missing when the day has not begun, or while a
   * timer runs. It never reaches back into another working day.
   */
  unnamedSince(now: number): number | undefined {
    if (this.running(this.user, now)) return;
    const times = [
      ...this.entriesOf(this.user).map((e) => e.end),
      ...[...this.accountsOf(this.user)].map(
        (a) => this.core.get("p:" + a).day,
      ),
    ].filter(
      (t): t is number =>
        typeof t === "number" && t >= workDayOf(now) && t <= now,
    );
    return times.length ? Math.max(...times) : undefined;
  }

  /** The day begins at `time`. Later on the same day, it skips the time before. */
  startDay(time: number, now: number): Message[] {
    return this.core.edit(
      [{ key: "p:" + this.user, fields: { day: time } }],
      now,
    );
  }

  /**
   * Names the time from `start` until now. Two stars in front mean a break, as
   * in gtimelog.
   */
  nameTime(
    text: string,
    start: number,
    now: number,
    isBreak = false,
  ): Message[] {
    if (start >= now) throw new Error("There is no time to name yet.");
    const label = text.replace(/^\*\*/, "").trim();
    return this.add(
      {
        label: label || (text ? "Break" : ""),
        start,
        end: now,
        isBreak: isBreak || text.startsWith("**"),
      },
      now,
    );
  }

  // ---- several accounts of one person ----------------------------------------------

  /** Says that `other` is also me. It counts once the other account says the same. */
  link(other: string, now: number, linked = true): Message[] {
    return this.core.edit(
      [{ key: "p:" + this.user, fields: { ["is:" + other]: linked } }],
      now,
    );
  }

  /** Accounts that say they are the same person as this user, still unconfirmed. */
  linkRequests(): string[] {
    const mine = this.core.get("p:" + this.user);
    return this.core
      .keys()
      .filter((k) => k.startsWith("p:"))
      .map((k) => k.slice(2))
      .filter(
        (other) =>
          other !== this.user &&
          this.core.get("p:" + other)["is:" + this.user] === true &&
          mine["is:" + other] !== true,
      );
  }

  /** Everyone with entries here, this user first. Linked accounts are one person. */
  people(): Person[] {
    const known = new Set([this.user]);
    for (const e of this.entries()) if (e.owner) known.add(e.owner);
    const done = new Set<string>();
    const out: Person[] = [];
    for (const id of known) {
      if (done.has(id)) continue;
      const accounts = [...this.accountsOf(id)];
      accounts.forEach((a) => done.add(a));
      out.push({ id, name: this.nameOf(id), accounts });
    }
    return out;
  }

  nameOf(user: string): string {
    const { name } = this.core.get("p:" + user);
    return typeof name === "string" && name ? name : user;
  }

  /** Tells the others the name of this user, if they do not know it yet. */
  introduce(name: string, now: number): Message[] {
    return !name || name === this.nameOf(this.user)
      ? []
      : this.core.edit([{ key: "p:" + this.user, fields: { name } }], now);
  }

  /** All accounts of the person behind this one. */
  accountsOf(user: string): Set<string> {
    const found = new Set([user]);
    for (const a of found)
      for (const [field, value] of Object.entries(this.core.get("p:" + a))) {
        const b = field.slice(3);
        if (
          field.startsWith("is:") &&
          value === true &&
          this.core.get("p:" + b)["is:" + a] === true
        )
          found.add(b);
      }
    return found;
  }
}
