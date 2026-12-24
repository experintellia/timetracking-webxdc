// The update format. Everything in here is stored in chats forever, so change it with care.

export const VERSION = 2;

export type Value = string | number | boolean | null;
export type Fields = Record<string, Value>;

/** One edit of one record. */
export type Change = {
  /** installation that made the change */
  d: string;
  /** its number: every installation counts its changes 1, 2, 3, … */
  n: number;
  /** when it was made, by the clock of that installation */
  t: number;
  /** stamp that decides which edit is later, left out when it equals `t` */
  s?: number;
  /** record: "e:<entry id>", "p:<user>" or "chat" */
  k: string;
  /** the fields that changed */
  f: Fields;
};

/** Missing numbers per installation, as [first, last] ranges. */
export type Ranges = Record<string, [number, number][]>;

export type Message = {
  v: typeof VERSION;
  from: string;
  /** when it was sent */
  t: number;
  /** when the sender first heard of this chat */
  since: number;
  /** per installation: the sender has every change up to this number */
  have: Record<string, number>;
  /** per installation: the highest number the sender knows of, if it has gaps */
  seen?: Record<string, number>;
  c: Change[];
  /** asks everyone to send these again */
  ask?: Ranges;
  /** answers the request that `[installation]` sent at `[time]` */
  re?: [string, number];
  /** in an answer: changes up to these numbers are older than `before`, from before the asker joined */
  skip?: { before: number; upto: Record<string, number> };
  /** sent unasked, because this installation seems to lack the changes */
  to?: string;
};

const isObject = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
const isTime = (x: unknown): x is number => Number.isFinite(x);
const isCount = (x: unknown): x is number =>
  Number.isSafeInteger(x) && (x as number) > 0;

export function isChange(x: unknown): x is Change {
  return (
    isObject(x) &&
    typeof x.d === "string" &&
    isCount(x.n) &&
    isTime(x.t) &&
    (x.s === undefined || isTime(x.s)) &&
    typeof x.k === "string" &&
    isObject(x.f) &&
    Object.values(x.f).every(
      (v) => v === null || ["string", "number", "boolean"].includes(typeof v),
    )
  );
}

/** The usable entries of a `{ installation: number }` object. */
export function counts(x: unknown): [string, number][] {
  return isObject(x)
    ? Object.entries(x).filter((e): e is [string, number] => isCount(e[1]))
    : [];
}

/** The usable entries of a `Ranges` object. */
export function ranges(x: unknown): [string, [number, number][]][] {
  if (!isObject(x)) return [];
  return Object.entries(x).map(([d, list]) => [
    d,
    (Array.isArray(list) ? list : []).filter(
      (r): r is [number, number] =>
        Array.isArray(r) && isCount(r[0]) && isCount(r[1]) && r[0] <= r[1],
    ),
  ]);
}

export function isMessage(x: unknown): x is Message {
  return (
    isObject(x) &&
    x.v === VERSION &&
    typeof x.from === "string" &&
    isTime(x.t) &&
    isTime(x.since) &&
    Array.isArray(x.c)
  );
}

export const byteLength = (x: unknown) =>
  new TextEncoder().encode(JSON.stringify(x)).length;
