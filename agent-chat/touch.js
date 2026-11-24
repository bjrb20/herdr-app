/** The smallest tap target, in logical px, on each side. */
export const TAP = 44;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

/** Whether the shown layout is the phone one (harns-mobile): it has the mobile-body stack. */
export const isTouch = (root) => Boolean(find(root, "mobile-body"));

/** Whether the phone layout shows its agent list (the drawer) now. */
export const drawerOpen = (root) => find(root, "mobile-body")?.active === "drawer";

/** A control's size: as designed with a pointer, at least TAP with touch. */
export const tap = (touch, size) => (touch ? Math.max(TAP, size) : size);

/** How far (px) a press must move before it is a swipe that scrolls, not a tap. */
export const SWIPE = 8;

/** The list's new scroll offset after a swipe of `dy` px from `from`, kept between 0 and `room`. */
export const swipeTo = (from, dy, room) => Math.min(Math.max(0, room), Math.max(0, from - dy));
