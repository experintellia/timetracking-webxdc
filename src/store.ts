import { Duration } from "luxon";
import { create } from "zustand";
import { getEntriesInTimeframeCutToIt, getMonthsOfEntry } from "./entryMaths";
import {
  connect,
  cleanLabel,
  countOnce,
  fixesFor,
  type Entry,
  type Fix,
  type Issue,
  type Message,
  type Person,
  type Tracker,
  type Work,
  within,
} from "./core";
import type { Fields } from "./core/format";
import "@webxdc/types/global";

export type TaskEntry = {
  /** unique id of entry */
  id: string;
  label: string;
  start: number;
  end?: number;
  /** difference between end-start, cached value for speed */
  duration?: number;
  /** Whether entry is marked as deleted */
  deleted?: true;
  /** breaks are not counted */
  is_break?: boolean;
};

type LabelData = {
  usage_count: number;
  last_used: number;
};

/** What the screens show. All of it is about one person: `person`. */
interface Store {
  /** webxdc document title/name,
   *  useful if you have multiple instances in a chat and want to tell them appart */
  documentTitle: string;
  /** everyone who has entries, the user of this device first */
  people: Person[];
  /** ID of the person that is shown */
  person: string;
  /** whether that is the user of this device; others can only be looked at */
  isMe: boolean;
  /** all entries by start time, including deleted ones */
  entries: TaskEntry[];
  /** the timer that is running */
  running?: TaskEntry;
  /** open entries by start time: the running one and those that were never stopped */
  openEntries: TaskEntry[];
  /** The time that counts, without breaks. Shared time counts once, so an entry
   * can be shorter here than in `entries`, or have several parts. */
  trackedEntries: TaskEntry[];
  /** the same time up to now, including the running timer */
  work: Work[];
  /** hours per month by project, "" is for everything */
  goals: Map<string, number>;
  /** what needs a look */
  issues: Issue[];
  /** labels of entries that are not deleted and not a break, last used first */
  labels: ({ label: string } & LabelData)[];
  /** months that have events */
  monthsWithEntries: { month: number; year: number }[];
  /** the user of this device names tasks when they are done */
  nameAfterwards: boolean;
  /** since when their time has no name yet, see `Tracker.unnamedSince` */
  unnamedSince?: number;

  setPerson(id: string): void;
  /** returns an array of how much time was spend on what labels since the specified timestamp */
  getTimeSpendByLabel(
    startTS: number,
    endTS?: number,
  ): { label: string; timeSpend: Duration }[];
}

export const useStore = create<Store>((set, get) => ({
  documentTitle: "",
  people: [],
  person: "",
  isMe: true,
  entries: [],
  openEntries: [],
  trackedEntries: [],
  work: [],
  goals: new Map(),
  issues: [],
  labels: [],
  monthsWithEntries: [],
  nameAfterwards: false,
  setPerson(person) {
    set({ person });
    refresh();
  },
  getTimeSpendByLabel(startTS, endTS = Date.now()) {
    // make sure to also include entries that are at the edge of the start/end
    const entries = getEntriesInTimeframeCutToIt(
      get().trackedEntries,
      startTS,
      endTS,
    );
    const data = new Map<string, number>();
    for (const { label, duration } of entries) {
      if (duration) data.set(label, (data.get(label) ?? 0) + duration);
    }
    return [...data].map(([label, ms]) => ({
      label,
      timeSpend: Duration.fromMillis(ms),
    }));
  },
}));

const toTaskEntry = (e: Entry): TaskEntry => ({
  id: e.id,
  label: e.label,
  start: e.start,
  ...(e.end !== undefined && { end: e.end, duration: e.end - e.start }),
  ...(e.deleted && { deleted: true }),
  is_break: e.isBreak,
});

/** Everything the screens need to know about one person. */
export function viewOf(tracker: Tracker, person: string, now: number) {
  const accounts = tracker.accountsOf(person);
  const entries = tracker
    .entries()
    .filter((e) => e.owner !== undefined && accounts.has(e.owner))
    .map(toTaskEntry);
  const byId = new Map(entries.map((e) => [e.id, e]));
  const running = byId.get(tracker.running(person, now)?.id ?? "");

  const trackedEntries = countOnce(tracker.spans(person, now)).flatMap(
    ({ id, start, end }): TaskEntry[] => {
      const { label, is_break } = byId.get(id)!;
      if (is_break) return [];
      return id === running?.id && end === now
        ? [{ id, label, start }]
        : [{ id, label, start, end, duration: end - start }];
    },
  );

  const labels = new Map<string, LabelData>();
  for (const { label, start, deleted, is_break } of entries) {
    if (deleted || is_break) continue;
    const usage_count = (labels.get(label)?.usage_count ?? 0) + 1;
    labels.set(label, { usage_count, last_used: start });
  }

  const months = new Map<number, { month: number; year: number }>();
  for (const e of entries)
    if (!e.deleted)
      for (const m of getMonthsOfEntry(e)) months.set(m.year * 12 + m.month, m);

  return {
    entries,
    running,
    openEntries: entries.filter((e) => e.end === undefined && !e.deleted),
    trackedEntries,
    work: trackedEntries.map(({ id, label, start, end = now }) => ({
      id,
      label,
      start,
      end,
    })),
    goals: tracker.goals(person),
    issues: tracker.issues(person, now),
    labels: [...labels]
      .map(([label, data]) => ({ label, ...data }))
      .sort((a, b) => b.last_used - a.last_used),
    monthsWithEntries: [...months].sort(([a], [b]) => a - b).map(([, m]) => m),
  };
}

let connection: Awaited<ReturnType<typeof connect>> | undefined;

const theConnection = () => {
  if (!connection) throw new Error("the updates are not loaded yet");
  return connection;
};

function refresh() {
  // while the stored updates are loading there is nothing to show yet
  if (!connection) return;
  const { tracker } = connection;
  const people = tracker.people();
  const me = people[0];
  const shown =
    people.find((p) => p.accounts.includes(useStore.getState().person)) ?? me;
  useStore.setState({
    documentTitle: tracker.title(),
    people,
    person: shown.id,
    isMe: shown === me,
    nameAfterwards: tracker.setting("afterwards") === true,
    unnamedSince: tracker.unnamedSince(Date.now()),
    ...viewOf(tracker, shown.id, Date.now()),
  });
}

let initialisation_started = false;

export async function init() {
  if (initialisation_started) {
    throw new Error("initialisation was already started");
  }
  initialisation_started = true;
  connection = await connect(window.webxdc, { onChange: refresh });
  refresh();
  setInterval(() => {
    theConnection().repair();
    refresh();
  }, 60_000);
}

/** The time of the shown person in a time range, for the spreadsheet. The
 * running timer is left out, because its end is not known yet. */
export function getSpans(from: number, to: number) {
  const { tracker } = theConnection();
  const { person, running } = useStore.getState();
  return within(tracker.spans(person, Date.now()), from, to)
    .filter(({ id }) => id !== running?.id)
    .map((span) => {
      const { label, isBreak } = tracker.entry(span.id)!;
      return { ...span, label, isBreak };
    });
}

/** Sends what the user did, and their name when the others do not know it yet. */
function send(messages: Message[], document?: string) {
  if (!messages.length) return;
  const { send, tracker } = theConnection();
  send(messages, document);
  send(tracker.introduce(window.webxdc.selfName, Date.now()));
}

export function startEntry(label: string) {
  send(theConnection().tracker.start(cleanLabel(label), Date.now()));
}

export function editEntry(
  id: string,
  changed: { label?: string; start?: number; end?: number; isBreak?: boolean },
) {
  const { label } = changed;
  send(
    theConnection().tracker.change(
      id,
      { ...changed, ...(label !== undefined && { label: cleanLabel(label) }) },
      Date.now(),
    ),
  );
}

export function endEntry(id: string, end = Date.now(), is_break = false) {
  send(theConnection().tracker.stop(id, end, Date.now(), is_break));
}

export function setNameAfterwards(on: boolean) {
  send(theConnection().tracker.changeSetting("afterwards", on, Date.now()));
}

/** Hours per month for a project, "" is for everything. 0 removes the goal. */
export function setGoal(project: string, hours: number) {
  send(theConnection().tracker.setGoal(project, hours, Date.now()));
}

export function startDay(time = Date.now()) {
  send(theConnection().tracker.startDay(time, Date.now()));
}

/** Names the time from `start` until now. */
export function nameTime(label: string, start: number, isBreak = false) {
  send(
    theConnection().tracker.nameTime(
      cleanLabel(label),
      start,
      Date.now(),
      isBreak,
    ),
  );
}

export const getFixes = (issue: Issue) =>
  fixesFor(theConnection().tracker, issue);

export function applyFix(fix: Fix) {
  send(theConnection().tracker.fix(fix, Date.now()));
}

export function markEntryAsDeleted(id: string) {
  send(theConnection().tracker.delete(id, Date.now()));
}

export function restoreEntry(id: string) {
  send(theConnection().tracker.restore(id, Date.now()));
}

export function createEntry(
  label: string,
  start: number,
  end: number,
  isBreak: boolean,
) {
  send(
    theConnection().tracker.add(
      { label: cleanLabel(label), start, end, isBreak },
      Date.now(),
    ),
  );
}

export type ImportedEntry = Parameters<Tracker["import"]>[0][number];

/** Entries that are already here are skipped. */
export function importEntries(entries: ImportedEntry[], owner: string) {
  const { messages, added, skipped } = theConnection().tracker.import(
    entries,
    owner,
    Date.now(),
  );
  send(messages);
  return { added, skipped };
}

export function setDocumentTitle(newTitle: string) {
  send(theConnection().tracker.setTitle(newTitle, Date.now()), newTitle);
}

/** Says that another account is also this user, or takes that back. */
export function linkAccount(account: string, linked: boolean) {
  send(theConnection().tracker.link(account, Date.now(), linked));
}

/** Links that need an answer or can be undone. */
export function getAccountLinks() {
  const { tracker } = theConnection();
  const me = window.webxdc.selfAddr;
  const mine = tracker.core.get("p:" + me);
  return {
    requests: tracker.linkRequests(),
    waiting: Object.keys(mine)
      .filter((field) => field.startsWith("is:") && mine[field] === true)
      .map((field) => field.slice(3))
      .filter((other) => !tracker.accountsOf(me).has(other)),
    linked: [...tracker.accountsOf(me)].filter((a) => a !== me),
    nameOf: (user: string) => tracker.nameOf(user),
  };
}

export function getEntryHistory(id: string): { time: number; what: string }[] {
  return theConnection()
    .tracker.history(id)
    .map(({ time, fields }) => ({ time, what: describeChange(fields) }));
}

const formatTime = (time: unknown) =>
  typeof time === "number" ? new Date(time).toLocaleString() : "open";

function describeChange(f: Fields): string {
  if ("start" in f && "label" in f)
    return `created as "${f.label}", ${formatTime(f.start)} to ${formatTime(f.end)}`;
  const parts: string[] = [];
  if ("label" in f) parts.push(`renamed to "${f.label}"`);
  if ("start" in f) parts.push(`start set to ${formatTime(f.start)}`);
  if ("end" in f)
    parts.push(
      f.end === null ? "opened again" : `end set to ${formatTime(f.end)}`,
    );
  if ("isBreak" in f)
    parts.push(f.isBreak ? "marked as a break" : "no longer a break");
  if ("confirmed" in f) parts.push("length confirmed");
  if ("deleted" in f) parts.push(f.deleted ? "deleted" : "restored");
  return parts.join(", ");
}

/** Updates that exist but did not arrive yet, for the debug page. */
export const getMissing = () => theConnection().tracker.core.missing();

if (localStorage.getItem("devmode") === "true") {
  (window as any).store = () => useStore.getState();
  (window as any).actions = {
    markEntryAsDeleted,
    editEntry,
    endEntry,
    startEntry,
  };
}
