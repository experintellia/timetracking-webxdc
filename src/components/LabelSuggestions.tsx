import { useMemo } from "react";
import { suggest } from "../core";
import { useStore } from "../store";

/** Known labels that fit what is typed. One that ends in ": " goes on inside that project. */
export function LabelSuggestions({
  typed,
  onPick,
  max = 8,
}: {
  typed: string;
  onPick: (label: string) => void;
  max?: number;
}) {
  const labels = useStore((s) => s.labels);
  const suggestions = useMemo(
    () =>
      suggest(
        labels.map((l) => l.label),
        typed,
        max,
      ),
    [labels, typed, max],
  );
  if (!suggestions.length) return null;
  return (
    <div className="flex flex-wrap gap-2 py-1" aria-label="suggestions">
      {suggestions.map((label) => (
        <button
          key={label}
          type="button"
          className="flex min-h-10 max-w-full items-center rounded-full border border-gray-400 px-3.5 hover:bg-gray-500/10 dark:border-gray-500"
          // keeps the keyboard open
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => onPick(label)}
        >
          <span className="truncate">
            {label.endsWith(": ") ? `${label}…` : label}
          </span>
        </button>
      ))}
    </div>
  );
}
