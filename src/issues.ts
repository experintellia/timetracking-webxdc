import type { Issue } from "./core";
import type { TaskEntry } from "./store";

const minutes = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

/** What to tell the user about each entry that needs a look, by entry ID. */
export function describeIssues(
  issues: Issue[],
  entries: TaskEntry[],
): Map<string, string[]> {
  const labels = new Map(entries.map((e) => [e.id, e.label]));
  const notes = new Map<string, string[]>();
  const add = (id: string, note: string) =>
    notes.set(id, [...(notes.get(id) ?? []), note]);

  for (const issue of issues) {
    switch (issue.kind) {
      case "never-stopped":
        add(issue.id, "Never stopped, so it is not counted. Set its end.");
        break;
      case "ends-before-start":
        add(issue.id, "Ends before it starts, so it is not counted.");
        break;
      case "in-the-future":
        add(issue.id, "Lies in the future.");
        break;
      case "very-long":
        add(issue.id, "Longer than 12 hours. Did you forget to stop it?");
        break;
      case "overlap": {
        const shared = `${minutes(issue.ms)}, counted once`;
        add(issue.a, `Overlaps with "${labels.get(issue.b)}" (${shared})`);
        add(issue.b, `Overlaps with "${labels.get(issue.a)}" (${shared})`);
      }
    }
  }
  return notes;
}
