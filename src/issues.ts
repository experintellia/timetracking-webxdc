import type { Fix, Issue } from "./core";
import type { TaskEntry } from "./store";
import { formatDuration } from "./util";

/** What to tell the user about an issue. `id` is the entry that it is shown on. */
export function describeIssue(
  issue: Issue,
  id: string,
  labelOf: (id: string) => string | undefined,
): string {
  switch (issue.kind) {
    case "never-stopped":
      return "Never stopped, so it is not counted. Set its end.";
    case "ends-before-start":
      return "Ends before it starts, so it is not counted.";
    case "in-the-future":
      return "Lies in the future.";
    case "very-long":
      return "Longer than 12 hours. Did you forget to stop it?";
    case "overlap": {
      const other = labelOf(issue.a === id ? issue.b : issue.a);
      const shared = formatDuration(Math.max(60_000, issue.ms));
      return `Overlaps with "${other}" (${shared}, counted once)`;
    }
  }
}

/** The issues of each entry, by entry ID. An overlap belongs to both entries. */
export function issuesByEntry(issues: Issue[]): Map<string, Issue[]> {
  const out = new Map<string, Issue[]>();
  for (const issue of issues)
    for (const id of issue.kind === "overlap"
      ? [issue.a, issue.b]
      : [issue.id]) {
      const list = out.get(id);
      if (list) list.push(issue);
      else out.set(id, [issue]);
    }
  return out;
}

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** The text of the button that applies a fix. */
export function describeFix(fix: Fix): string {
  const { label } = fix.entry;
  switch (fix.kind) {
    case "end-at-next":
      return `End "${label}" at ${time(fix.next.start)}, when "${fix.next.label}" starts`;
    case "start-after":
      return `Start "${label}" at ${time(fix.previous.end)}, when "${fix.previous.label}" ends`;
    case "split":
      return `Split "${label}" around "${fix.inner.label}"`;
    case "swap":
      return "Swap start and end";
    case "accept":
      return `It really took ${formatDuration(fix.entry.end - fix.entry.start)}`;
  }
}

export const labelLookup = (entries: TaskEntry[]) => {
  const labels = new Map(entries.map((e) => [e.id, e.label]));
  return (id: string) => labels.get(id);
};
