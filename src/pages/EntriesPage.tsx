import {
  StopIcon,
  ExclamationTriangleIcon,
  WrenchIcon,
  EyeIcon,
  EyeSlashIcon,
  PlusIcon,
  EllipsisVerticalIcon,
} from "@heroicons/react/24/outline";
import {
  defaultRangeExtractor,
  useVirtualizer,
  Range,
} from "@tanstack/react-virtual";
import { DateTime } from "luxon";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  Fragment,
  useMemo,
  useCallback,
} from "react";
import { Dialog, Transition } from "@headlessui/react";

import { useStore, TaskEntry, endEntry } from "../store";
import { dayOf, perDay } from "../core";
import { useProjectColor } from "../components/projectColor";
import { TaskLabel } from "../components/TaskLabel";
import { useNow } from "../useNow";
import { formatDuration } from "../util";
import { describeIssue, issuesByEntry, labelLookup } from "../issues";
import { FixDialog } from "../components/FixDialog";
import { useNavigate, useNavigationType } from "react-router-dom";

enum EntryType {
  Daymarker,
  TaskEntry,
}

type Daymarker = { id: string; type: EntryType.Daymarker; ts: number };

/** How the list was left, for the way back from an entry. */
type Place = { time: number; onlyIssues: boolean; showDeleted: boolean };
let lastPlace: Place | undefined;

/** Height of a day heading, which covers the top of the list. */
const HEADING = 36;

export function EntriesPage() {
  const navigate = useNavigate();
  // tapping the tab starts at the newest entry instead
  const isWayBack = useNavigationType() === "POP";
  const [back] = useState(() => (isWayBack ? lastPlace : undefined));
  const colorOf = useProjectColor();
  const work = useStore((store) => store.work);
  const dayTotals = useMemo(() => perDay(work), [work]);
  const raw_entries = useStore((store) => store.entries);
  const isMe = useStore((store) => store.isMe);
  const running = useStore((store) => store.running);
  const issues = useStore((store) => store.issues);
  const issuesOf = useMemo(() => issuesByEntry(issues), [issues]);
  const labelOf = useMemo(() => labelLookup(raw_entries), [raw_entries]);
  const [fixing, setFixing] = useState<TaskEntry["id"] | null>(null);
  const entryToFix =
    fixing !== null && issuesOf.has(fixing)
      ? raw_entries.find((e) => e.id === fixing)
      : undefined;
  const [onlyIssues, setOnlyIssues] = useState(back?.onlyIssues ?? false);
  // when the last one is fixed, show everything again
  const filterIssues = onlyIssues && issues.length > 0;
  const [showDeleted, setShowDeleted] = useState(back?.showDeleted ?? false);
  const [showBreaks, setShowBreaks] = useState(
    localStorage.getItem("showBreaks") !== "false",
  );

  const toggleShowBreaks = () => {
    const newValue = !showBreaks;
    localStorage.setItem("showBreaks", JSON.stringify(newValue));
    setShowBreaks(newValue);
  };

  const { entries, stickyIndexes } = useMemo(() => {
    let entries: ((TaskEntry & { type: EntryType.TaskEntry }) | Daymarker)[] =
      [];

    const sortedEntries = [...raw_entries].sort((a, b) => a.start - b.start);
    // for debugging, sort entries via duration .sort((a, b) => (a.duration || 0) - (b.duration || 0));

    let currentEndOfDay = 0;
    const stickyIndexes = [];
    for (const entry of sortedEntries) {
      const { deleted, is_break } = entry;
      if ((!showDeleted && deleted) || (!showBreaks && is_break)) {
        continue;
      }
      if (filterIssues && !issuesOf.has(entry.id)) {
        continue;
      }

      if (entry.start > currentEndOfDay) {
        const newEndOfDay = DateTime.fromMillis(entry.start).endOf("day");
        const index = entries.push({
          id: `daymarker${newEndOfDay.toUTC()}`,
          type: EntryType.Daymarker,
          ts: newEndOfDay.toMillis(),
        });
        stickyIndexes.push(index - 1);
        currentEndOfDay = newEndOfDay.toMillis();
      }

      entries.push({ ...entry, type: EntryType.TaskEntry });
    }

    return { entries, stickyIndexes };
  }, [raw_entries, showDeleted, showBreaks, filterIssues, issuesOf]);

  const parentRef = useRef<HTMLDivElement | null>(null);
  const activeStickyIndexRef = useRef<number>(0);
  const isSticky = (index: number) => stickyIndexes.includes(index);
  const isActiveSticky = (index: number) =>
    activeStickyIndexRef.current === index;

  const rowVirtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (index) => (isSticky(index) ? HEADING : 85),
    overscan: 5,
    scrollPaddingStart: HEADING,
    getItemKey: (index) => entries[index].id,
    rangeExtractor: useCallback(
      (range: Range) => {
        activeStickyIndexRef.current =
          [...stickyIndexes]
            .reverse()
            .find((index) => range.startIndex >= index) || 0;

        const next = new Set([
          activeStickyIndexRef.current,
          ...defaultRangeExtractor(range),
        ]);

        return [...next].sort((a, b) => a - b);
      },
      [stickyIndexes],
    ),
  });

  /** Where the list was sent to: the entries from a time on, or the newest ones. */
  const target = useRef<{ time?: number } | null>(null);

  const topOfTarget = () => {
    const list = parentRef.current;
    if (!list || !target.current) return undefined;
    const { time } = target.current;
    const end = list.scrollHeight - list.clientHeight;
    const index =
      time === undefined
        ? -1
        : entries.findIndex(
            (e) => e.type === EntryType.TaskEntry && e.start >= time,
          );
    if (index < 0) return end;
    return Math.min(
      end,
      rowVirtualizer.getOffsetForIndex(index, "start")?.[0] ?? end,
    );
  };
  const scrollToTarget = () => {
    const top = topOfTarget();
    if (top !== undefined) parentRef.current!.scrollTop = top;
  };

  /** Shows the entries from this time on. Without a time, the newest ones. */
  const goTo = (time?: number) => {
    target.current = { time };
    scrollToTarget();
  };

  // The height of an entry is only known once it is on the screen, so the
  // target moves a bit after scrolling there.
  const height = rowVirtualizer.getTotalSize();
  useLayoutEffect(scrollToTarget, [height]);

  const onScroll = () => {
    const top = topOfTarget();
    // scrolled away by the user
    if (
      top !== undefined &&
      Math.abs(parentRef.current!.scrollTop - top) > HEADING
    )
      target.current = null;
    updateFirstTime();
  };

  // when the first entry on the screen started
  const firstTime = useRef(back?.time);
  const updateFirstTime = () => {
    const top = parentRef.current?.scrollTop;
    if (top === undefined || !entries.length) return;
    const index =
      rowVirtualizer.getVirtualItemForOffset(top + HEADING)?.index ?? 0;
    const entry = entries
      .slice(index, index + 2)
      .find((e) => e.type === EntryType.TaskEntry);
    if (entry?.type === EntryType.TaskEntry) firstTime.current = entry.start;
  };

  useEffect(() => goTo(back?.time), []);
  // other entries are shown now, but still from the same time
  const isFirst = useRef(true);
  useEffect(() => {
    if (!isFirst.current) goTo(firstTime.current);
    isFirst.current = false;
    // a short list does not scroll, so nothing else would notice what is on top
    updateFirstTime();
  }, [filterIssues, showDeleted, showBreaks]);

  const shown = useRef({ onlyIssues, showDeleted });
  shown.current = { onlyIssues, showDeleted };
  useEffect(
    () => () => {
      lastPlace = { ...shown.current, time: firstTime.current ?? Date.now() };
    },
    [],
  );

  const [contextMenuShown, setContextMenuShown] = useState(false);

  return (
    <div className="flex h-full w-full flex-col">
      <div>
        <div className="flex items-center py-2 pl-4 pr-2">
          <h1 className="grow truncate text-2xl font-bold">Entries</h1>
          <button
            aria-label="menu"
            className="p-2"
            onClick={() => setContextMenuShown(true)}
          >
            <EllipsisVerticalIcon className="w-6" />
          </button>
        </div>
        <Transition appear show={contextMenuShown} as={Fragment}>
          <Dialog
            as="div"
            aria-label="Menu"
            className="relative z-10"
            onClose={() => setContextMenuShown(false)}
          >
            <Transition.Child
              as={Fragment}
              enter="ease-out duration-300"
              enterFrom="opacity-0"
              enterTo="opacity-100"
              leave="ease-in duration-200"
              leaveFrom="opacity-100"
              leaveTo="opacity-0"
            >
              <div className="fixed inset-0 bg-black bg-opacity-20" />
            </Transition.Child>

            <div className="fixed inset-0 overflow-y-auto">
              <div className="flex min-h-full items-start justify-end p-2 text-center">
                <Transition.Child
                  as={Fragment}
                  enter="ease-out duration-300"
                  enterFrom="opacity-0 scale-95"
                  enterTo="opacity-100 scale-100"
                  leave="ease-in duration-200"
                  leaveFrom="opacity-100 scale-100"
                  leaveTo="opacity-0 scale-95"
                >
                  <Dialog.Panel className="entries-menu">
                    <div className="flex flex-col items-start">
                      <button
                        onClick={() => {
                          setShowDeleted(!showDeleted);
                          setContextMenuShown(false);
                        }}
                      >
                        {showDeleted ? (
                          <EyeSlashIcon className="icon" />
                        ) : (
                          <EyeIcon className="icon" />
                        )}
                        {showDeleted ? "Hide deleted" : "Show deleted"}
                      </button>
                      <button
                        onClick={() => {
                          toggleShowBreaks();
                          setContextMenuShown(false);
                        }}
                      >
                        {showBreaks ? (
                          <EyeSlashIcon className="icon" />
                        ) : (
                          <EyeIcon className="icon" />
                        )}

                        {showBreaks ? "Hide breaks" : "Show breaks"}
                      </button>
                      {isMe && (
                        <button onClick={() => navigate("/entries/create")}>
                          <PlusIcon className="icon" />
                          Add an entry
                        </button>
                      )}
                    </div>
                  </Dialog.Panel>
                </Transition.Child>
              </div>
            </div>
          </Dialog>
        </Transition>
        {issues.length > 0 && (
          <button
            className="flex min-h-12 w-full items-center bg-[#ffd66b] px-4 text-start font-semibold text-gray-900"
            onClick={() => setOnlyIssues(!filterIssues)}
          >
            <ExclamationTriangleIcon className="mr-2 w-5 shrink-0" />
            <span className="grow">
              {issues.length === 1
                ? "1 thing to check"
                : `${issues.length} things to check`}
            </span>
            <span className="font-medium underline">
              {filterIssues ? "Show all entries" : "Show only these"}
            </span>
          </button>
        )}
      </div>
      <div
        ref={parentRef}
        onScroll={onScroll}
        className="h-full w-full flex-grow overflow-auto overscroll-auto entries-page-entries"
      >
        {entries.length === 0 && (
          <p className="flex h-full items-center justify-center p-8 text-center text-[--chart-muted]">
            {raw_entries.some((e) => !e.deleted)
              ? "Nothing to show"
              : "No entries yet. They appear here once you track something."}
          </p>
        )}
        {entries.length !== 0 && (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const entry = entries[virtualRow.index];
              return (
                <div
                  key={virtualRow.key}
                  data-index={virtualRow.index}
                  ref={rowVirtualizer.measureElement}
                  style={{
                    ...(isSticky(virtualRow.index)
                      ? {
                          zIndex: 1,
                        }
                      : {}),
                    ...(isActiveSticky(virtualRow.index)
                      ? {
                          position: "sticky",
                        }
                      : {
                          position: "absolute",
                          transform: `translateY(${virtualRow.start}px)`,
                        }),
                    top: 0,
                    left: 0,
                    width: "100%",
                  }}
                >
                  {entry.type === EntryType.Daymarker && (
                    <DayMarker
                      ts={entry.ts}
                      ms={dayTotals.get(dayOf(entry.ts))}
                    />
                  )}
                  {entry.type === EntryType.TaskEntry && (
                    <Entry
                      entry={entry}
                      canEdit={isMe}
                      isRunning={entry.id === running?.id}
                      color={
                        entry.is_break
                          ? "var(--chart-rest)"
                          : colorOf(entry.label).mark
                      }
                      notes={issuesOf
                        .get(entry.id)
                        ?.map((issue) =>
                          describeIssue(issue, entry.id, labelOf),
                        )}
                      onFix={setFixing}
                      onEdit={(id: TaskEntry["id"]) =>
                        navigate(`/entries/${encodeURIComponent(id)}`)
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {entryToFix && (
        <FixDialog
          entry={entryToFix}
          issues={issuesOf.get(entryToFix.id)!}
          labelOf={labelOf}
          onEdit={() =>
            navigate(`/entries/${encodeURIComponent(entryToFix.id)}`)
          }
          onClose={() => setFixing(null)}
        />
      )}
    </div>
  );
}

function DayMarker({ ts, ms = 0 }: { ts: number; ms?: number }) {
  return (
    <div className="flex justify-between gap-2 bg-gray-100 px-4 py-1.5 font-semibold dark:bg-[#2b323a]">
      <span>
        {DateTime.fromMillis(ts).toLocaleString({
          weekday: "long",
          day: "numeric",
          month: "long",
          ...(!DateTime.fromMillis(ts).hasSame(DateTime.now(), "year") && {
            year: "numeric",
          }),
        })}
      </span>
      {ms > 0 && (
        <span className="shrink-0 tabular-nums">{formatDuration(ms)}</span>
      )}
    </div>
  );
}

function Entry({
  entry,
  canEdit,
  isRunning,
  color,
  notes,
  onEdit,
  onFix,
}: {
  entry: TaskEntry;
  canEdit: boolean;
  isRunning: boolean;
  /** CSS colour of its project */
  color: string;
  /** what is wrong with it */
  notes?: string[];
  onEdit: (id: TaskEntry["id"]) => void;
  onFix: (id: TaskEntry["id"]) => void;
}) {
  const showTime = (time: number) =>
    DateTime.fromMillis(time).toLocaleString(DateTime.TIME_SIMPLE);
  const canFix = canEdit && notes;
  const canStop = canEdit && isRunning;

  return (
    <div className="entries-page-entry">
      <button
        className="flex w-full gap-3 px-4 py-2 text-start"
        disabled={!canEdit}
        onClick={() => onEdit(entry.id)}
      >
        <div className="min-w-0 grow">
          <div
            className={`break-words ${
              entry.deleted
                ? "text-red-800 line-through dark:text-red-400"
                : entry.is_break
                  ? "opacity-80"
                  : "font-semibold"
            }`}
          >
            {entry.is_break ? (
              `${entry.label}${entry.label === "Break" ? "" : " (break)"}`
            ) : (
              <TaskLabel label={entry.label} />
            )}
          </div>
          {notes?.map((note) => (
            <div
              key={note}
              className="text-sm text-amber-800 dark:text-amber-400"
            >
              {note}
            </div>
          ))}
        </div>
        <div
          className={`shrink-0 whitespace-nowrap text-end text-[0.95rem] tabular-nums ${
            entry.deleted || entry.is_break ? "opacity-80" : ""
          }`}
        >
          <div>{showTime(entry.start)}</div>
          <div className="font-bold">
            {isRunning ? (
              <UpdatingDurationSince startTS={entry.start} />
            ) : (
              !!entry.duration && formatDuration(entry.duration)
            )}
          </div>
          <div className="opacity-80">
            {entry.end ? showTime(entry.end) : isRunning ? "now" : "..."}
          </div>
        </div>
        <span
          className="w-2 shrink-0 self-stretch"
          style={{ backgroundColor: color }}
        />
      </button>
      {(canFix || canStop) && (
        <div className="flex gap-2 px-4 pb-3">
          {canFix && (
            <button
              className="btn btn-sm"
              aria-label="fix entry"
              onClick={() => onFix(entry.id)}
            >
              <WrenchIcon className="w-5" /> Fix
            </button>
          )}
          {canStop && (
            <button
              className="btn btn-sm"
              aria-label="stop entry"
              onClick={() => endEntry(entry.id)}
            >
              <StopIcon className="w-5" /> Stop
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function UpdatingDurationSince({ startTS }: { startTS: number }) {
  return <>{formatDuration(useNow() - startTS)}</>;
}
