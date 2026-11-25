/**
 * Agents a pane shows as a chat (agent-chat's per-pane Chat | Terminal). terminal.park takes the agent's pane and its
 * herdr.space/herdr.tab labels away, so herdr's agents() leaves it out. This puts it back from terminals() and the
 * chat pane registry (the shared key herdr-chat.panes), in its chat pane's tab, with that pane as its pane.
 * The same file is in agent-chat and machine-sidebar; it has no herdr import, so node tests can load it.
 */
export function withParked(list, map, terms, panes, spaces) {
  if (!map || typeof map !== "object") return list;
  const chats = new Map();
  for (const p of panes) {
    const e = p.mod === "agent-chat" ? map[p.pane] : null;
    if (e?.terminal && (!chats.has(e.terminal) || p.focused)) chats.set(e.terminal, p);
  }
  if (!chats.size) return list;
  const listed = new Set(list.map((a) => a.address));
  const out = list.map((a) => {
    const p = a.pane ? null : chats.get(a.address);
    return p ? { ...a, pane: p.pane, focused: a.focused || p.focused } : a;
  });
  for (const [address, p] of chats) {
    if (listed.has(address)) continue;
    const term = terms.find((x) => x.address === address);
    if (!term || term.state === "finished") continue;
    const space = spaces.find((s) => (s.tabs ?? []).some((tb) => tb.id === p.tab));
    const tabIndex = space ? space.tabs.findIndex((tb) => tb.id === p.tab) : -1;
    const tab = tabIndex >= 0 ? space.tabs[tabIndex] : null;
    const status = typeof term.status === "string" ? term.status : term.status?.state ?? "idle";
    out.push({
      address, pane: p.pane, space: space?.id ?? "", space_name: space?.name ?? "", tab: p.tab, tab_index: tabIndex,
      tab_name: tab?.name ?? "", status, app: term.app ?? term.report?.app ?? term.status?.app ?? term.agent ?? null,
      program: term.program, title: term.title ?? "", pane_name: map[p.pane]?.name ?? null, seq: 0, pinned: false,
      focused: p.focused, chatPane: true,
    });
  }
  return out;
}
