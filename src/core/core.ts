import {
  byteLength,
  counts,
  isChange,
  isMessage,
  ranges,
  VERSION,
  type Change,
  type Fields,
  type Message,
  type Ranges,
  type Value,
} from "./format";

const MINUTE = 60_000;

export const settings = {
  /** each update repeats this many recent changes, so most losses repair themselves */
  repeat: 5,
  /**
   * Updates often just arrive late, so wait this long before asking for them.
   * The wait doubles with every request for the same gap: about 15 in a year.
   */
  askAfter: 10 * MINUTE,
  /** and until nothing has arrived for this long, in case more is on its way */
  settle: MINUTE,
  /** send a change again when someone wrote this much later and still lacks it */
  offerAfter: 60 * MINUTE,
  /** when the installation that made a change stays away this long, others send it */
  offerForOthersAfter: 24 * 60 * MINUTE,
  /** a device never asks for changes from longer than this before it joined */
  beforeJoining: 24 * 60 * MINUTE,
};

type Cell = { value: Value; stamp: number; by: string };
type Peer = {
  /** newest update, by its own clock */
  t: number;
  since: number;
  have: Map<string, number>;
  seen: Map<string, number>;
  /** open request */
  ask?: { t: number; ranges: [string, [number, number][]][] };
  /** time of its newest request that somebody answered */
  answered: number;
  /** when somebody last sent it something unasked, and when this device did */
  offeredByAny: number;
  offeredByMe: number;
};

const raise = <K>(map: Map<K, number>, key: K, value: number) => {
  if (value > (map.get(key) ?? 0)) map.set(key, value);
};

/** Any order that every device agrees on will do. */
function wins(a: Cell, b: Cell | undefined): boolean {
  if (!b) return true;
  if (a.stamp !== b.stamp) return a.stamp > b.stamp;
  if (a.by !== b.by) return a.by > b.by;
  return JSON.stringify(a.value) > JSON.stringify(b.value);
}

/**
 * Keeps records in sync between devices that only exchange updates, which may
 * arrive late, in any order, twice or never. It combines what it receives and
 * never makes anything up. It knows nothing about time tracking.
 *
 * All of its state follows from the updates it received, so replaying them
 * after a restart gives the same state again.
 *
 * Methods that return messages have already applied them; the caller sends them.
 */
export class SyncCore {
  /** two installations use this ID; take a new one with `setDevice` */
  clash = false;
  /** someone in the chat uses a version with a newer format */
  newerVersionSeen = false;

  /** goes up whenever a record changes */
  revision = 0;

  private records = new Map<string, Map<string, Cell>>();
  /** installation -> number -> change; more than one only after an ID clash */
  private log = new Map<string, Map<number, Change[]>>();
  private recent: Change[] = [];
  /** installation -> everything up to this number is here */
  private full = new Map<string, number>();
  /** installation -> highest number known to exist */
  private top = new Map<string, number>();
  /** installation -> when that number became known */
  private topSince = new Map<string, number>();
  private lastArrival = -Infinity;
  /** `installation:first number of a gap` -> own requests for it */
  private asked = new Map<string, { times: number; last: number }>();
  private skips: { before: number; upto: [string, number][] }[] = [];
  /** installation -> up to here from before this device joined, so not missing */
  private floor = new Map<string, number>();
  private since = Infinity;
  private peers = new Map<string, Peer>();

  constructor(
    private device: string,
    private maxBytes = 128_000,
  ) {}

  setDevice(id: string) {
    this.device = id;
    this.clash = false;
  }

  // ---- reading ---------------------------------------------------------------

  keys(): string[] {
    return [...this.records.keys()];
  }

  get(key: string): Record<string, Value | undefined> {
    const record = this.records.get(key);
    const out: Record<string, Value | undefined> = Object.create(null);
    record?.forEach((cell, field) => (out[field] = cell.value));
    return out;
  }

  /** Every known edit of one record, oldest first. */
  history(key: string): Change[] {
    const out: Change[] = [];
    for (const numbers of this.log.values())
      for (const changes of numbers.values())
        out.push(...changes.filter((c) => c.k === key));
    return out.sort((a, b) => a.t - b.t || a.n - b.n);
  }

  /** ranges of changes that exist but never arrived */
  missing(): Ranges {
    const out: Ranges = {};
    for (const [d, top] of this.top) {
      const full = this.full.get(d) ?? 0;
      if (full >= top) continue;
      const list: [number, number][] = [];
      let next = full + 1;
      const numbers = [...(this.log.get(d)?.keys() ?? [])]
        .filter((n) => n > full)
        .sort((a, b) => a - b);
      for (const n of numbers) {
        if (n > next) list.push([next, n - 1]);
        next = n + 1;
      }
      if (next <= top) list.push([next, top]);
      out[d] = list;
    }
    return out;
  }

  // ---- receiving ---------------------------------------------------------------

  /** @returns whether this was an update of this format */
  receive(message: unknown, now: number): boolean {
    if (!isMessage(message)) {
      const v = (message as Message | null | undefined)?.v;
      if (typeof v === "number" && v > VERSION) this.newerVersionSeen = true;
      return false;
    }
    const m = message;
    // a clock that runs ahead must not make this device wait forever
    const t = Math.min(m.t, now);
    // `since` of others says nothing about when this device joined
    const since = m.from === this.device ? m.since : m.t;
    const joinedEarlier = since < this.since;
    if (joinedEarlier) this.since = since;

    if (m.from !== this.device) this.lastArrival = now;
    for (const c of m.c) if (isChange(c)) this.store(c, t);
    for (const [d, n] of [...counts(m.have), ...counts(m.seen)])
      this.noteNumber(d, n, t);
    if (m.skip && Number.isFinite(m.skip.before))
      this.skips.push({ before: m.skip.before, upto: counts(m.skip.upto) });
    if (this.skips.length && (m.skip || joinedEarlier)) this.findFloor();

    this.countFull();
    this.noteSender(m, t);
    return true;
  }

  private noteNumber(d: string, n: number, t: number) {
    if (n <= (this.top.get(d) ?? 0)) return;
    this.top.set(d, n);
    this.topSince.set(d, t);
  }

  private store(c: Change, t: number) {
    let numbers = this.log.get(c.d);
    if (!numbers) this.log.set(c.d, (numbers = new Map()));
    const known = numbers.get(c.n);
    if (known?.some((k) => k.t === c.t && k.k === c.k)) return;
    if (known) {
      known.push(c);
      if (c.d === this.device) this.clash = true;
    } else {
      numbers.set(c.n, [c]);
      this.noteNumber(c.d, c.n, t);
    }
    this.recent.push(c);
    if (this.recent.length > settings.repeat) this.recent.shift();
    this.merge(c.k, c.f, c.s ?? c.t, c.d);
  }

  /** Applies an edit that has no number, for example from the old format. */
  merge(key: string, fields: Fields, stamp: number, by: string) {
    let record = this.records.get(key);
    if (!record) this.records.set(key, (record = new Map()));
    for (const [field, value] of Object.entries(fields)) {
      const cell = { value, stamp, by };
      if (!wins(cell, record.get(field))) continue;
      record.set(field, cell);
      this.revision++;
    }
  }

  /** A skip stops being valid when updates turn up that are older than expected. */
  private findFloor() {
    const limit = this.since - settings.beforeJoining;
    this.floor.clear();
    this.full.clear();
    for (const skip of this.skips)
      if (skip.before <= limit)
        for (const [d, n] of skip.upto) raise(this.floor, d, n);
  }

  private countFull() {
    for (const d of this.top.keys()) {
      const numbers = this.log.get(d);
      let full = this.full.get(d) ?? this.floor.get(d) ?? 0;
      while (numbers?.has(full + 1)) full++;
      this.full.set(d, full);
    }
  }

  private peer(id: string): Peer {
    let p = this.peers.get(id);
    if (!p) {
      p = {
        t: -Infinity,
        since: Infinity,
        have: new Map(),
        seen: new Map(),
        answered: -Infinity,
        offeredByAny: -Infinity,
        offeredByMe: -Infinity,
      };
      this.peers.set(id, p);
    }
    return p;
  }

  private noteSender(m: Message, t: number) {
    if (m.from === this.device) {
      for (const [d, list] of ranges(m.ask))
        for (const [first] of list) {
          const key = `${d}:${first}`;
          const times = (this.asked.get(key)?.times ?? 0) + 1;
          this.asked.set(key, { times, last: t });
        }
    } else {
      const p = this.peer(m.from);
      p.t = Math.max(p.t, t);
      p.since = Math.min(p.since, m.since);
      for (const [d, n] of counts(m.have)) {
        raise(p.have, d, n);
        raise(p.seen, d, n);
      }
      for (const [d, n] of counts(m.seen)) raise(p.seen, d, n);
      if (m.ask && m.t > (p.ask?.t ?? -Infinity))
        p.ask = { t: m.t, ranges: ranges(m.ask) };
    }
    if (Array.isArray(m.re) && typeof m.re[0] === "string") {
      const p = this.peer(m.re[0]);
      p.answered = Math.max(p.answered, Number(m.re[1]) || 0);
    }
    if (typeof m.to === "string") {
      const p = this.peer(m.to);
      p.offeredByAny = Math.max(p.offeredByAny, t);
      if (m.from === this.device) p.offeredByMe = Math.max(p.offeredByMe, t);
    }
  }

  // ---- editing -----------------------------------------------------------------

  /**
   * Edits records, all in the same update where they fit.
   * With `stamp`, the edit counts as made then instead of now.
   */
  edit(
    edits: { key: string; fields: Fields; stamp?: number }[],
    now: number,
  ): Message[] {
    const repeats = this.recent.slice();
    const changes = edits.map(({ key, fields, stamp }) => {
      // later than anything seen for this record, so that an edit from a device
      // whose clock runs ahead can always be corrected
      let s = now;
      this.records.get(key)?.forEach((c) => (s = Math.max(s, c.stamp + 1)));
      const c: Change = {
        d: this.device,
        n: (this.top.get(this.device) ?? 0) + 1,
        t: now,
        k: key,
        f: fields,
      };
      if ((stamp ?? s) !== now) c.s = stamp ?? s;
      this.store(c, now);
      return c;
    });
    return changes.length ? this.pack([...changes, ...repeats], now) : [];
  }

  /** Splits changes into as many updates as the size limit needs. */
  private pack(
    changes: Change[],
    now: number,
    extra: Partial<Message> = {},
  ): Message[] {
    this.since = Math.min(this.since, now);
    this.countFull();
    const seen = [...this.top].filter(([d, n]) => n > (this.full.get(d) ?? 0));
    const create = (): Message => ({
      v: VERSION,
      from: this.device,
      t: now,
      since: this.since,
      have: Object.fromEntries([...this.full].filter(([, n]) => n > 0)),
      ...(seen.length && { seen: Object.fromEntries(seen) }),
      ...extra,
      c: [],
    });
    // the messenger wraps the update, which also takes some bytes
    const room = this.maxBytes - 500 - byteLength(create());
    let current = create();
    const out = [current];
    let used = 0;
    for (const c of changes) {
      const size = byteLength(c) + 1;
      if (used && used + size > room) {
        out.push((current = create()));
        used = 0;
      }
      current.c.push(c);
      used += size;
    }
    for (const m of out) this.receive(m, now);
    return out;
  }

  // ---- repairing -----------------------------------------------------------------

  /**
   * Answers requests, sends again what others seem to lack, or asks for what is
   * missing here. Call it every now and then, once all stored updates are loaded.
   */
  repair(now: number): Message[] {
    for (const [id, p] of this.peers) {
      if (id === this.device) continue;
      const messages = this.answer(id, p, now) ?? this.offer(id, p, now);
      if (messages) return messages;
    }
    return this.ask(now);
  }

  private answer(id: string, p: Peer, now: number): Message[] | undefined {
    if (!p.ask || p.ask.t <= p.answered) return;
    // a different wait on every device, so that usually only one answers
    let hash = 7;
    for (const char of this.device + id + p.ask.t)
      hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    if (now < p.ask.t + ((hash % 16) / 16) * settings.askAfter) return;

    const before = p.since - settings.beforeJoining;
    const changes: Change[] = [];
    const upto: Record<string, number> = {};
    for (const [d, list] of p.ask.ranges) {
      const numbers = this.log.get(d);
      if (!numbers) continue;
      for (let n = 1; numbers.get(n)?.every((c) => c.t < before); n++)
        upto[d] = n;
      const wanted = list.filter(([, last]) => last > (p.have.get(d) ?? 0));
      if (!wanted.length) continue;
      for (const [n, cs] of numbers)
        if (n > (upto[d] ?? 0) && wanted.some(([a, b]) => n >= a && n <= b))
          changes.push(...cs);
      if ((upto[d] ?? 0) <= (p.have.get(d) ?? 0)) delete upto[d];
    }
    const skip = Object.keys(upto).length ? { before, upto } : undefined;
    if (!changes.length && !skip) return;
    return this.pack(changes, now, {
      re: [id, p.ask.t],
      ...(skip && { skip }),
    });
  }

  /** It wrote long after a change without knowing of it, so it cannot ask. */
  private offer(id: string, p: Peer, now: number): Message[] | undefined {
    const forOthers =
      now > p.t + settings.offerForOthersAfter && p.t > p.offeredByAny;
    if (!forOthers && p.t <= p.offeredByMe) return;
    const changes: Change[] = [];
    for (const d of forOthers ? this.log.keys() : [this.device]) {
      if (d === id || (this.top.get(d) ?? 0) <= (p.seen.get(d) ?? 0)) continue;
      for (const [n, cs] of this.log.get(d) ?? [])
        if (n > (p.seen.get(d) ?? 0))
          for (const c of cs)
            if (
              c.t + settings.offerAfter < p.t &&
              c.t >= p.since - settings.beforeJoining
            )
              changes.push(c);
    }
    if (changes.length) return this.pack(changes, now, { to: id });
  }

  private ask(now: number): Message[] {
    if (now < this.lastArrival + settings.settle) return [];
    const ask: Ranges = {};
    for (const [d, list] of Object.entries(this.missing())) {
      const due = list.filter(([first, last]) => {
        const { times, last: asked } = this.asked.get(`${d}:${first}`) ?? {
          times: 0,
          last: -Infinity,
        };
        // the change after the gap shows since when it exists
        const after = this.log.get(d)?.get(last + 1)?.[0]?.t;
        const since = after ?? this.topSince.get(d) ?? now;
        return now > Math.max(since, asked) + settings.askAfter * 2 ** times;
      });
      if (due.length) ask[d] = due.slice(0, 50);
    }
    return Object.keys(ask).length ? this.pack([], now, { ask }) : [];
  }
}
