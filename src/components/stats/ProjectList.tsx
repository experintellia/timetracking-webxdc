import { ChevronRightIcon } from "@heroicons/react/24/outline";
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

/** Projects and tasks with their time. Those with something in them can be opened. */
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
  const total = items.reduce((sum, i) => sum + i.ms, 0);
  const colors = new Map(slices.map((s) => [s.path, s.color]));
  const longest = Math.max(...items.map((i) => i.ms));

  return (
    <div className="chart px-3 py-2">
      <div className="flex items-center">
        <h2 className="grow font-medium">Where the time went</h2>
        <select
          aria-label="order"
          className="select select-bordered select-xs py-0"
          value={order}
          onChange={(ev) => setOrder(ev.target.value as Order)}
        >
          <option value="time">Most time first</option>
          <option value="recent">Last used first</option>
          <option value="name">By name</option>
        </select>
      </div>
      <ul>
        {[...items].sort(orders[order]).map((item) => {
          const own = item.path === project;
          const row = (
            <>
              <span className="flex w-full items-baseline gap-2">
                <span className="min-w-0 grow break-words">
                  {own ? `${item.name} itself` : item.name}
                </span>
                <span className="shrink-0 tabular-nums">
                  {formatDuration(item.ms)}
                </span>
                <span className="w-10 shrink-0 text-end text-sm tabular-nums text-[--chart-muted]">
                  {Math.round((item.ms / total) * 100)}%
                </span>
                <ChevronRightIcon
                  className={`w-4 shrink-0 self-center ${item.hasMore ? "" : "invisible"}`}
                />
              </span>
              <span
                className="mt-0.5 block h-1 rounded"
                style={{
                  width: `${(item.ms / longest) * 100}%`,
                  background: colorOf(colors.get(item.path) ?? -1),
                }}
              />
            </>
          );
          return (
            <li key={item.path}>
              {own ? (
                <div className="py-1.5">{row}</div>
              ) : (
                <button
                  className="block w-full py-1.5 text-start"
                  onClick={() => onOpen(item.path)}
                >
                  {row}
                </button>
              )}
            </li>
          );
        })}
        <li className="flex border-t border-[--chart-line] py-1.5 font-medium">
          <span className="grow">Total</span>
          <span className="mr-[4.5rem] tabular-nums">
            {formatDuration(total)}
          </span>
        </li>
      </ul>
    </div>
  );
}
