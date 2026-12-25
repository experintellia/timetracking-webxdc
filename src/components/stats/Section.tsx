import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";

const KEY = "stats_open";

/** The sections that were left open, for the next time. */
const openSections = (): string[] => {
  try {
    const names = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(names) ? names : [];
  } catch {
    return [];
  }
};

/** A part of the page that is folded up until someone wants to see it. */
export function Section({
  name,
  title,
  hint,
  children,
}: {
  /** what its state is stored under */
  name: string;
  title: string;
  /** the most important thing in it, readable without opening it */
  hint?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => openSections().includes(name));
  const toggle = () => {
    const others = openSections().filter((other) => other !== name);
    localStorage.setItem(
      KEY,
      JSON.stringify(open ? others : [...others, name]),
    );
    setOpen(!open);
  };
  return (
    <section className="chart mx-4 border-t border-[--chart-line]">
      <h2>
        <button
          className="flex min-h-14 w-full items-center gap-3 text-start"
          aria-expanded={open}
          onClick={toggle}
        >
          <span className="shrink-0 font-semibold">{title}</span>
          <span className="min-w-0 grow truncate text-end text-sm text-[--chart-muted]">
            {hint}
          </span>
          <ChevronDownIcon
            className={`w-5 shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      {open && <div className="pb-4">{children}</div>}
    </section>
  );
}
