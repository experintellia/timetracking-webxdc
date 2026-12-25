// Keeps the app inside the part of the screen that the on-screen keyboard
// leaves free. iPhones put the keyboard on top of the page, which keeps its
// size, and move the whole page up to show the field. When the keyboard closes
// they do not always move it back.

const isIOS = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // iPads pretend to be a Mac
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Whether a drag that begins here moves something inside of the app. */
function canScroll(element: Element | null): boolean {
  for (
    ;
    element && element !== document.body;
    element = element.parentElement
  ) {
    if (element.matches("input, textarea, select")) return true;
    const { overflowX, overflowY } = getComputedStyle(element);
    const scrolls = (overflow: string) => /auto|scroll/.test(overflow);
    if (
      (scrolls(overflowY) && element.scrollHeight > element.clientHeight) ||
      (scrolls(overflowX) && element.scrollWidth > element.clientWidth)
    )
      return true;
  }
  return false;
}

export function followKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;
  let open = false;

  const fit = () => {
    // zooming in makes the visible part smaller too, that is not a keyboard
    const height = viewport.height * viewport.scale;
    const wasOpen = open;
    open = height < window.innerHeight - 1;
    root.classList.toggle("keyboard-open", open);
    if (open) root.style.setProperty("--free-height", `${height}px`);
    else root.style.removeProperty("--free-height");

    if (viewport.scale > 1.01) return;
    // the app has less room now, so the field may have moved out of its list
    if (open && !wasOpen)
      document.activeElement?.scrollIntoView({ block: "nearest" });
    // only things inside of the app scroll, never the page itself
    if (window.scrollY || viewport.offsetTop) window.scrollTo(0, 0);
  };
  viewport.addEventListener("resize", fit);
  viewport.addEventListener("scroll", fit);
  fit();

  // After the keyboard was open, iPhones let people drag the whole app up by
  // its height.
  if (isIOS())
    document.addEventListener(
      "touchmove",
      (event) => {
        if (event.touches.length > 1 || viewport.scale > 1.01) return;
        if (event.cancelable && !canScroll(event.target as Element))
          event.preventDefault();
      },
      { passive: false },
    );
}
