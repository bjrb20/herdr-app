/** The desktop layout and the phone layout that take turns by window width. */
export const DESKTOP = "harns", MOBILE = "harns-mobile";
/** Below this window width (logical px) the desktop layout gives way to the phone one. */
export const MOBILE_BELOW = 600;
/** Above this width the phone layout gives way to the desktop one. The gap stops a window near one line from flipping. */
export const DESKTOP_ABOVE = 720;
/**
 * How long (ms) a width must hold before the layout switches: a window being dragged doesn't flip on the way, and a
 * switch asked for in the first size report after another switch would be lost.
 */
export const SETTLE_MS = 400;
/** A width under this is not a real window (a first layout pass, a minimised window): it switches nothing. */
export const MIN_REAL = 280;

/**
 * The layout to switch to while `current` shows in a window `width` px wide, or null to stay. `available` is
 * `layouts()`; `auto` is false when the person turned the switch off (shared `harness.mobile-auto`).
 */
export function layoutFor(current, width, available = [DESKTOP, MOBILE], auto = true) {
  if (!auto || !Number.isFinite(width) || width < MIN_REAL) return null;
  if (current === DESKTOP && width < MOBILE_BELOW && available.includes(MOBILE)) return MOBILE;
  if (current === MOBILE && width > DESKTOP_ABOVE && available.includes(DESKTOP)) return DESKTOP;
  return null;
}

/** The window's width seen from the desktop layout's status bar: its own width, plus the sidebar's when it shows. */
export function desktopWidth(statusWidth, sidebar) {
  return statusWidth + (sidebar && !sidebar.hidden ? (sidebar.size?.px ?? 0) + 1 : 0);
}
