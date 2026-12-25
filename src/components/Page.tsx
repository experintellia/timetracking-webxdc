import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";

/** A screen that was opened from another one, with a way back at the top. */
export function Page({
  title,
  action,
  children,
}: {
  title: string;
  /** a button on the other side of the title */
  action?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-12 shrink-0 items-center gap-2 border-b border-[--chart-line] px-2">
        <button
          className="flex min-h-11 flex-1 items-center text-[--active]"
          onClick={() => navigate(-1)}
        >
          <ChevronLeftIcon className="w-5" /> Back
        </button>
        <h1 className="truncate text-lg font-bold">{title}</h1>
        <div className="flex flex-1 justify-end">{action}</div>
      </div>
      <div className="min-h-0 grow overflow-y-auto overscroll-contain px-4 py-4">
        {children}
      </div>
    </div>
  );
}
