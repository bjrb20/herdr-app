/**
 * Agents a pane shows as a chat (agent-chat's per-pane Chat | Terminal). terminal.park takes the agent's pane and its
 * herdr.space/herdr.tab labels away, so herdr's agents() leaves it out. This puts it back from terminals() and the
 * chat pane registry (the shared key herdr-chat.panes), in its chat pane's tab, with that pane as its pane.
 * The registry stays on the computer that made the chat pane. So agent-chat also labels the terminal with its chat
 * pane's tab (TAB_LABEL, which reaches every computer). An agent another computer shows as a chat is listed from that
 * label, in that tab, with no pane here and `elsewhere` set: a click peeks at it.
 * The same file is in agent-chat and machine-sidebar; it has no herdr import, so node tests can load it.
 */
export const TAB_LABEL = "herdr-chat.tab";

/** An agent entry, like herdr's agents(), for a parked terminal in a tab, or null when that tab isn't known here. */
function parkedAgent(term, tabId, spaces) {
  const space = spaces.find((s) => (s.tabs ?? []).some((tb) => tb.id === tabId));
  const tabIndex = space ? space.tabs.findIndex((tb) => tb.id === tabId) : -1;
  const tab = tabIndex >= 0 ? space.tabs[tabIndex] : null;
  const status = typeof term.status === "string" ? term.status : term.status?.state ?? "idle";
  return {
    address: term.address, space: space?.id ?? "", space_name: space?.name ?? "", tab: tabId, tab_index: tabIndex,
    tab_name: tab?.name ?? "", status, app: term.app ?? term.report?.app ?? term.status?.app ?? term.agent ?? null,
    program: term.program, title: term.title ?? "", seq: 0, pinned: false,
  };
}

/** The agents other computers show as chats: labelled with a tab known here, and in no terminal pane. */
function elsewhere(listed, terms, spaces) {
  const out = [];
  for (const term of terms) {
    const label = term.labels?.[TAB_LABEL];
    // A terminal with herdr.tab is back in a terminal pane, so an old chat label on it says nothing.
    if (!label || term.labels["herdr.tab"] || term.state === "finished" || listed.has(term.address)) continue;
    // Labels use the ids of the terminal's own computer; here another computer's ids start with its name.
    const slash = term.address.indexOf("/");
    const a = parkedAgent(term, slash < 0 ? label : `${term.address.slice(0, slash)}/${label}`, spaces);
    if (a.space && a.app) out.push({ ...a, pane: null, pane_name: null, focused: false, elsewhere: true });
  }
  return out;
}

export function withParked(list, map, terms, panes, spaces) {
  const chats = new Map();
  for (const p of panes) {
    const e = p.mod === "agent-chat" ? map?.[p.pane] : null;
    if (e?.terminal && (!chats.has(e.terminal) || p.focused)) chats.set(e.terminal, p);
  }
  const listed = new Set(list.map((a) => a.address));
  const out = list.map((a) => {
    const p = a.pane ? null : chats.get(a.address);
    return p ? { ...a, pane: p.pane, focused: a.focused || p.focused } : a;
  });
  for (const [address, p] of chats) {
    if (listed.has(address)) continue;
    const term = terms.find((x) => x.address === address);
    if (!term || term.state === "finished") continue;
    listed.add(address);
    out.push({ ...parkedAgent(term, p.tab, spaces), pane: p.pane, pane_name: map[p.pane]?.name ?? null, focused: p.focused, chatPane: true });
  }
  const others = elsewhere(listed, terms, spaces);
  if (!chats.size && !others.length) return list;
  return [...out, ...others];
}
