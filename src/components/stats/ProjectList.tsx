import { useState } from "react";
import type { ProjectTime, Slice } from "../../core";
import { formatDuration } from "../../util";
import { colorOf } from "./Pie";

const orders = {
  time: (a: ProjectTime, b: ProjectTime) => b.ms - a.ms,
  recent: (a: ProjectTime, b: ProjectTime) => b.last - a.last,
  name: (a: ProjectTime, b: ProjectTime) => a.name.localeCompare(b.name),
};
type Order = keyof typeof orders;

/** Projects and tasks with their time. Tapping one opens it. */
export function ProjectList({
  items,
  slices,
  project,
  onOpen,
}: {
  items: ProjectTime[];
  /** of the pie, for the colours */
  slices: Slice[];
  /** what is open now, "" for everything */
  project: string;
  onOpen: (path: string) => void;
}) {
  const [order, setOrder] = useState<Order>("time");
  const colors = new Map(slices.map((s) => [s.path, s.color]));

  return (
    <div className="min-w-0 grow basis-48">
      <ul>
        {[...items].sort(orders[order]).map((item) => {
          const own = item.path === project;
          const row = (
            <>
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ background: colorOf(colors.get(item.path) ?? -1) }}
              />
              <span className="min-w-0 grow break-words font-medium">
                {own ? `${item.name} itself` : item.name}
              </span>
              <span className="shrink-0 text-sm tabular-nums">
                {formatDuration(item.ms)}
              </span>
            </>
          );
          const look = "flex min-h-10 w-full items-center gap-2 text-start";
          return (
            <li key={item.path}>
              {own ? (
                <div className={look}>{row}</div>
              ) : (
                <button className={look} onClick={() => onOpen(item.path)}>
                  {row}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {items.length > 5 && (
        <select
          aria-label="order"
          className="select select-bordered select-sm mt-2 w-full py-0"
          value={order}
          onChange={(ev) => setOrder(ev.target.value as Order)}
        >
          <option value="time">Most time first</option>
          <option value="recent">Last used first</option>
          <option value="name">By name</option>
        </select>
      )}
    </div>
  );
}
