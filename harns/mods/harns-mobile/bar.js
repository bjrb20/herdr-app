/** The smallest tap target, in logical px, on each side. */
export const TAP = 44;

/** The node with this id in a layout tree, or null. */
export function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

/** The phone layout's state from its tree: whether the agent list or the board shows, and which of Chat or Terminal. */
export function barState(root) {
  const body = find(root, "mobile-body")?.active;
  return {
    drawer: body === "drawer",
    board: body === "board",
    view: find(root, "chat-view")?.active === "chat-panel" ? "chat" : "terminal",
  };
}

/**
 * The top bar's controls, left to right, each at least TAP px both ways. `command` is the [name, args] a tap runs, or
 * null when the tap has nothing to do. `canChat`: the focused terminal is an agent the chat can show.
 */
export function barControls({ drawer, board = false, view, canChat }) {
  const back = ["layout.select", { stack: "mobile-body", child: "chat-view" }];
  // A sheet (the agent list or the orchestrator's board) shows alone, with one button that closes it.
  if (board) return [{ id: "menu", icon: "x", label: "Close the board", w: TAP, h: TAP, on: true, command: back }];
  const menu = {
    id: "menu", icon: drawer ? "x" : "sidebar", label: drawer ? "Close the agent list" : "Open the agent list",
    w: TAP, h: TAP, on: drawer, command: drawer ? back : ["layout.select", { stack: "mobile-body", child: "drawer" }],
  };
  if (drawer) return [menu];
  const part = (id, label, icon, enabled) => {
    const on = view === id;
    return { id, label, icon, w: 84, h: TAP, on, enabled, command: on || !enabled ? null : ["agent-chat.toggle", {}] };
  };
  const boardButton = {
    id: "board", icon: "board", label: "Open the orchestrator's board", w: TAP, h: TAP, on: false,
    command: ["layout.select", { stack: "mobile-body", child: "board" }],
  };
  return [menu, part("chat", "Chat", "message", canChat), part("terminal", "Terminal", "terminal", true), boardButton];
}
