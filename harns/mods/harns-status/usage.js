/** A window as the bar shows it at `now` (epoch seconds): past its reset, nothing is used yet. */
export function current(window, now = Date.now() / 1000) {
  if (!window) return null;
  return window.resetsAt != null && window.resetsAt <= now ? { used: 0, resetsAt: null } : window;
}
