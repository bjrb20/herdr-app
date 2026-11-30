/**
 * Chat | Terminal per pane. Herdr gives each pane one body for its whole life: a terminal or a mod. So a pane shows an
 * agent's chat as a chat pane: an agent-chat mod pane (props {chat, tab, id}: see chatProps) in the place where the agent's
 * terminal pane was. The terminal keeps running without a pane (terminal.park) and gets one back on the toggle
 * (terminal.keep). Herdr saves mod panes with their tab, so a pane's view stays across focus changes, layout
 * switches and restarts. The shared key CHAT_PANES maps each chat pane to its agent.
 *
 * This file has no herdr import, so node tests can load it.
 */

export const CHAT_PANES = "herdr-chat.panes";

/** The registry from its shared value: {[pane]: {terminal, id, tab, name}}. Bad entries are left out. */
export function chatPanes(value) {
  const out = {};
  if (!value || typeof value !== "object") return out;
  for (const [pane, e] of Object.entries(value)) if (e && typeof e.terminal === "string" && e.terminal) out[pane] = e;
  return out;
}

/** The registry entry of a chat pane, or null when the pane is not one. */
export function chatEntry(map, pane) {
  return (pane && map[pane]) || null;
}

/** Which view a pane shows: "chat" for a chat pane, "terminal" for a terminal pane, null for another mod pane. */
export function viewOf(p, map) {
  if (!p) return null;
  if (p.mod === "agent-chat" && chatEntry(map, p.pane)) return "chat";
  return p.terminal ? "terminal" : null;
}

/**
 * What a toggle on the focused pane does, or null for nothing:
 * - {kind: "chat", pane, terminal, tab, name}: put a chat pane in the place of this agent's terminal pane.
 * - {kind: "terminal", pane, terminal, shown}: put the terminal back in the place of this chat pane. `shown` is the
 *   agent's terminal pane when it has one already (a chat opened beside it), else null.
 * `supported(app)`: the chat can show this program. `chatOn`: herdr-chat.chat is not false.
 */
export function toggleStep({ pane, panes, map, chatOn, supported }) {
  const p = panes.find(x => x.pane === pane);
  if (!p) return null;
  const view = viewOf(p, map);
  if (view === "chat") {
    const e = chatEntry(map, p.pane);
    const shown = panes.find(x => x.terminal === e.terminal)?.pane ?? null;
    return { kind: "terminal", pane: p.pane, terminal: e.terminal, shown };
  }
  if (view === "terminal" && chatOn && supported(p.app)) return { kind: "chat", pane: p.pane, terminal: p.terminal, tab: p.tab, name: p.name ?? null };
  return null;
}

/** The chat pane a split made: a new agent-chat mod pane in that tab, or null while it isn't there yet. */
export function newChatPane(before, panes, tab) {
  return panes.find(x => !before.has(x.pane) && x.mod === "agent-chat" && x.tab === tab)?.pane ?? null;
}

/** A chat pane of this agent, the focused one first, or null. */
export function chatPaneOf(map, panes, terminal) {
  const mine = panes.filter(x => x.mod === "agent-chat" && chatEntry(map, x.pane)?.terminal === terminal);
  return (mine.find(x => x.focused) ?? mine[0])?.pane ?? null;
}

/** A tab id or terminal address as its own computer writes it: another computer's start with its name and "/". */
export function ownTabId(tab) {
  return tab.slice(tab.lastIndexOf("/") + 1);
}

/**
 * A chat pane's props. Herdr stores mod props as given, and every computer reads them: an address with this computer's
 * machine prefix ("mac1/t8") means nothing on mac1 itself. So the props hold the agent and its tab as their own
 * computer writes them, and pinAddress() adds the reader's prefix back.
 */
export function chatProps(terminal, tab, id) {
  return { chat: ownTabId(terminal), tab: ownTabId(tab ?? ""), id };
}

/**
 * The agent a chat pane shows, as this computer names it. With `tab` (chatProps): the tab's id here gives the machine
 * prefix, as a chat pane is in its agent's tab. Older props hold the maker's address: it is right where it exists, and
 * a prefix that names no remote machine here (`remotes`) is this computer's own name elsewhere. Null without a pin.
 */
export function pinAddress(p, spaces, terms, remotes) {
  const chat = typeof p?.chat === "string" ? p.chat : "";
  if (!chat) return null;
  if (p.tab) {
    for (const s of spaces ?? []) for (const tb of s.tabs ?? []) {
      if (tb.id === p.tab || tb.id.endsWith(`/${p.tab}`)) return tb.id.slice(0, tb.id.length - p.tab.length) + ownTabId(chat);
    }
  }
  if (!chat.includes("/") || terms.some(x => x.address === chat)) return chat;
  return remotes.includes(chat.slice(0, chat.lastIndexOf("/"))) ? chat : ownTabId(chat);
}

/**
 * The chat labels still to write, as [terminal, tab]: for each agent this registry shows as a chat that is in no
 * terminal pane (no herdr.tab label) and isn't labelled with that tab yet. This covers chat panes opened before the
 * label existed, and a label that didn't reach its computer.
 */
export function missingTabLabels(map, terms, label) {
  const out = new Map();
  for (const e of Object.values(map)) {
    const t = e.tab && terms.find(x => x.address === e.terminal);
    if (!t || t.state === "finished" || t.labels?.["herdr.tab"] || out.has(e.terminal)) continue;
    // Two chat panes of one agent: either tab will do, so a label naming one of them stays.
    const tabs = Object.values(map).filter(x => x.terminal === e.terminal && x.tab).map(x => ownTabId(x.tab));
    if (!tabs.includes(t.labels?.[label])) out.set(e.terminal, ownTabId(e.tab));
  }
  return [...out];
}

/**
 * The registry without the entries of chat panes that are gone. Only a tab Herdr still shows panes of can lose
 * entries: while panes() is loading (a restart, a remote machine) every entry stays.
 */
export function pruned(map, panes) {
  const ids = new Set(panes.map(x => x.pane)), tabs = new Set(panes.map(x => x.tab));
  const out = {};
  for (const [pane, e] of Object.entries(map)) if (ids.has(pane) || !e.tab || !tabs.has(e.tab)) out[pane] = e;
  return out;
}

/** The agent a pane shows: its terminal, or a chat pane's agent. */
export function agentOfPane(p, map) {
  if (!p) return null;
  return p.terminal ?? chatEntry(map, p.pane)?.terminal ?? null;
}
