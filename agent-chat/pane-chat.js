import { panes, focused, terminals, run, shared, setShared, notify, hc } from "herdr";
import { CHAT_PANES, chatPanes, newChatPane, pruned, ownTabId, missingTabLabels, chatProps } from "./panes.js";
import { TAB_LABEL } from "./parked.js";

const WAIT_STEP = 50, WAIT_MS = 3000;

/** The registry of chat panes, without the panes that are gone. */
export function chatMap() {
  return chatPanes(shared(CHAT_PANES));
}

function write(map) {
  setShared(CHAT_PANES, map);
}

/** Tells every computer which tab shows this agent as a chat (parked.js reads it); an empty tab takes that back. */
function labelTab(terminal, tab) {
  hc(["label", terminal, `${TAB_LABEL}=${tab ? ownTabId(tab) : ""}`]).catch(() => {});
}

const RELABEL_MS = 30000, labelledAt = new Map();

/** Writes the chat labels that are missing, each at most once in RELABEL_MS. */
function syncTabLabels(map) {
  for (const [terminal, tab] of missingTabLabels(map, terminals(), TAB_LABEL)) {
    if (Date.now() - (labelledAt.get(terminal) ?? 0) < RELABEL_MS) continue;
    labelledAt.set(terminal, Date.now());
    labelTab(terminal, tab);
  }
}

/** Drops the entries of chat panes that are gone (pane.close on a chat pane, a closed tab). */
export function pruneChatPanes() {
  const map = chatMap(), list = panes();
  if (!list.length) return;
  const next = pruned(map, list);
  if (Object.keys(next).length !== Object.keys(map).length) write(next);
  syncTabLabels(next);
}

async function waitFor(cx, find) {
  for (let waited = 0; waited <= WAIT_MS; waited += WAIT_STEP) {
    const found = find();
    if (found) return found;
    await cx.sleep(WAIT_STEP);
  }
  return null;
}

/**
 * Puts a chat pane in the place of an agent's terminal pane (step from toggleStep). With `beside`, the terminal pane
 * stays and the chat opens to its right. Returns an error text, or "" when it worked.
 */
export async function openChatPane(step, cx, beside = false) {
  const before = new Set(panes().map(x => x.pane));
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  run("pane.split", { pane: step.pane, direction: "right", mod: "agent-chat", props: chatProps(step.terminal, step.tab, id) });
  const pane = await waitFor(cx, () => newChatPane(before, panes(), step.tab));
  if (!pane) return "The chat pane did not open.";
  write({ ...chatMap(), [pane]: { terminal: step.terminal, id, tab: step.tab, name: step.name } });
  // Herdr gives a removed pane's room to the pane before it: the chat goes first, so it gets the whole place.
  if (!beside) { run("pane.swap", { pane, target: step.pane }); run("terminal.park", { terminal: step.terminal }); labelTab(step.terminal, step.tab); }
  run("pane.focus", { pane });
  return "";
}

/**
 * Puts the agent's terminal back in the place of a chat pane (step from toggleStep). Returns an error text, or ""
 * when it worked.
 */
export async function closeChatPane(step, cx) {
  const map = chatMap(), entry = map[step.pane];
  const forget = () => { const next = chatMap(); delete next[step.pane]; write(next); };
  const alive = terminals().some(x => x.address === step.terminal);
  if (step.shown || !alive) {
    run("pane.close", { pane: step.pane });
    if (step.shown) run("pane.focus", { pane: step.shown });
    forget();
    return "";
  }
  if (focused()?.pane !== step.pane) run("pane.focus", { pane: step.pane });
  run("terminal.keep", { terminal: step.terminal, place: "right" });
  const back = await waitFor(cx, () => panes().find(x => x.terminal === step.terminal));
  if (!back) return "The terminal did not come back. Open it from the agent list.";
  run("pane.swap", { pane: back.pane, target: step.pane });
  run("pane.close", { pane: step.pane });
  run("pane.focus", { pane: back.pane });
  if (entry?.name) run("pane.rename", { pane: back.pane, name: entry.name });
  forget();
  labelTab(step.terminal, "");
  return "";
}

const TOGGLE_PANE = "herdr-chat.toggle-pane", REQUEST_MS = 1000;

/** A header button's toggle: for its own pane, which may not have the keyboard yet. */
export function requestToggle(pane) {
  if (!pane) return;
  setShared(TOGGLE_PANE, { pane, at: Date.now() });
  run("pane.focus", { pane });
  run("agent-chat.toggle", {});
}

/** The pane a toggle acts on: the one a header button named just now, else the focused one. */
export function togglePane() {
  const asked = shared(TOGGLE_PANE);
  if (asked?.pane && Date.now() - (asked.at ?? 0) < REQUEST_MS) return asked.pane;
  return focused()?.pane ?? null;
}

export function notifyError(body) {
  notify({ title: "Chat | Terminal", body, level: "error" });
}

/** Closes a chat pane whose agent ended. Only for this computer's agents: another machine's can be out of reach. */
export function closeIfGone(pane, terminal) {
  if (!pane || terminal.includes("/")) return false;
  const list = terminals();
  if (!list.length || list.some(x => x.address === terminal)) return false;
  run("pane.close", { pane });
  const next = chatMap(); delete next[pane]; write(next);
  return true;
}
