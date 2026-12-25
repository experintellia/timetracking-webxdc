import { type TouchEvent, useRef } from "react";

const MIN_WAY = 60;
const MAX_TIME = 700;
/** swipes from the edge of the screen belong to the phone, for going back */
const EDGE = 24;

/** Whether something here already moves sideways or uses the drag itself. */
function usesDrag(element: Element, end: Element): boolean {
  for (let e: Element | null = element; e && e !== end; e = e.parentElement) {
    if (e.matches("input, select, textarea")) return true;
    if (
      e.scrollWidth > e.clientWidth &&
      /auto|scroll/.test(getComputedStyle(e).overflowX)
    )
      return true;
  }
  return false;
}

/** Handlers for an element that can be swiped to the left and right. */
export function useSwipe(onSwipe: (direction: "left" | "right") => void) {
  const start = useRef<{ x: number; y: number; time: number } | null>(null);

  return {
    onTouchStart(ev: TouchEvent) {
      const { clientX: x, clientY: y } = ev.touches[0];
      const target = ev.target as Element;
      const ignore =
        ev.touches.length > 1 ||
        (window.visualViewport?.scale ?? 1) > 1.01 ||
        x < EDGE ||
        x > window.innerWidth - EDGE ||
        // a dialog, which is somewhere else in the page
        !ev.currentTarget.contains(target) ||
        usesDrag(target, ev.currentTarget);
      start.current = ignore ? null : { x, y, time: Date.now() };
    },
    onTouchCancel() {
      start.current = null;
    },
    onTouchEnd(ev: TouchEvent) {
      const from = start.current;
      start.current = null;
      if (!from || Date.now() - from.time > MAX_TIME) return;
      const way = ev.changedTouches[0].clientX - from.x;
      const down = ev.changedTouches[0].clientY - from.y;
      if (Math.abs(way) < MIN_WAY || Math.abs(way) < 2 * Math.abs(down)) return;
      onSwipe(way < 0 ? "left" : "right");
    },
  };
}
