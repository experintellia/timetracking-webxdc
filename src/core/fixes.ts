// Ways to solve an issue with one tap.
import { VERY_LONG, type Entry, type Issue, type Tracker } from "./tracker";

export type Fix =
  /** the entry ends when `next` starts */
  | { kind: "end-at-next"; entry: Entry; next: Entry }
  /** the entry starts when `previous` ends */
  | { kind: "start-after"; entry: Entry; previous: Entry & { end: number } }
  /** the entry makes room for `inner` and goes on after it */
  | { kind: "split"; entry: Entry; inner: Entry & { end: number } }
  | { kind: "swap"; entry: Entry & { end: number } }
  /** the entry really was that long */
  | { kind: "accept"; entry: Entry & { end: number } };

const hasEnd = (e: Entry): e is Entry & { end: number } => e.end !== undefined;

/** What can be offered for an issue. Empty when only the user can know. */
export function fixesFor(tracker: Tracker, issue: Issue): Fix[] {
  if (issue.kind === "overlap") {
    const a = tracker.entry(issue.a);
    const b = tracker.entry(issue.b);
    // a running timer has no end yet, so nothing can start after it
    if (!a || !b) return [];
    const fixes: Fix[] = [];
    if (hasEnd(a) && hasEnd(b) && a.start < b.start && b.end < a.end)
      fixes.push({ kind: "split", entry: a, inner: b });
    if (a.start < b.start)
      fixes.push({ kind: "end-at-next", entry: a, next: b });
    if (hasEnd(a) && (!hasEnd(b) || a.end < b.end))
      fixes.push({ kind: "start-after", entry: b, previous: a });
    else if (a.start === b.start && hasEnd(b) && (!hasEnd(a) || b.end < a.end))
      fixes.push({ kind: "start-after", entry: a, previous: b });
    return fixes;
  }

  const entry = tracker.entry(issue.id);
  if (!entry) return [];
  const fixes: Fix[] = [];
  if (issue.kind === "very-long" || issue.kind === "never-stopped") {
    const next = tracker
      .entriesOf(entry.owner ?? "")
      .find((e) => e.start > entry.start);
    if (next && next.start - entry.start <= VERY_LONG)
      fixes.push({ kind: "end-at-next", entry, next });
  }
  if (issue.kind === "very-long" && hasEnd(entry))
    fixes.push({ kind: "accept", entry });
  if (issue.kind === "ends-before-start" && hasEnd(entry))
    fixes.push({ kind: "swap", entry });
  return fixes;
}
