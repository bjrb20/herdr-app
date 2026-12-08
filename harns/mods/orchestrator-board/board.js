/**
 * The orchestrator's board (board.md in the orchestrator vault): a "_Last sweep: YYYY-MM-DD HH:MM_" line and one table,
 * agent | engine | project | space | repo | branch | provider | status | PR | next. Read-only here.
 * This file has no herdr import, so node tests can load it.
 */

export const STALE_MS = 30 * 60 * 1000;
const COLUMNS = ["agent", "engine", "project", "space", "repo", "branch", "provider", "status", "pr", "next"];

/** The cells of a table line, or null when the line is not one. */
function cells(line) {
  const s = line.trim();
  if (!s.startsWith("|") || !s.endsWith("|") || s.length < 2) return null;
  return s.slice(1, -1).split("|").map((c) => c.trim());
}

/** The sweep time from "_Last sweep: 2026-11-25 11:50_" (local time), or null. */
export function sweepTime(text) {
  const m = /_Last sweep:\s*(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(text);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

/** A PR cell as {text, url}: a markdown link, a URL (a GitHub pull request shows as #N), or plain text; null for "-". */
export function prOf(cell) {
  const s = (cell ?? "").trim();
  if (!s || s === "-" || s === "—") return null;
  const md = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(s);
  if (md) return { text: md[1], url: md[2] };
  if (/^https?:\/\/\S+$/.test(s)) {
    const pull = /\/pull\/(\d+)/.exec(s);
    return { text: pull ? `#${pull[1]}` : s.replace(/^https?:\/\//, ""), url: s };
  }
  return { text: s, url: null };
}

const PULL_URL = /https?:\/\/github\.com\/[^/\s)]+\/[^/\s)]+\/pull\/\d+/g;

/**
 * Every PR in a PR cell. A cell with two or more pull request URLs (a stack) gives one {text: "#N", url} each, in
 * the cell's order. A cell with one pull request URL in other text gives {text: "#N", url}. Any other cell gives
 * what prOf gives, or [].
 */
export function prsOf(cell) {
  const urls = [...new Set(String(cell ?? "").match(PULL_URL) ?? [])];
  const pill = (url) => ({ text: `#${url.slice(url.lastIndexOf("/") + 1)}`, url });
  if (urls.length > 1) return urls.map(pill);
  const one = prOf(cell);
  if (one && !one.url && urls.length === 1) return [pill(urls[0])];
  return one ? [one] : [];
}

/**
 * The board from its text: {sweep: Date | null, rows: [{agent, status, next, pr, prs, project, space}]}. Rows are the table
 * lines with the header's 10 cells, after the header, also past a note line between them. The header and its
 * separator are not rows.
 */
export function parseBoard(text) {
  const lines = String(text ?? "").split(/\r?\n/);
  const rows = [];
  let header = false;
  for (const line of lines) {
    const c = cells(line);
    if (!c) continue;
    if (!header) {
      if (c[0]?.toLowerCase() === "agent" && c.length === COLUMNS.length) header = true;
      continue;
    }
    if (c.length !== COLUMNS.length || c.every((x) => /^:?-{3,}:?$/.test(x))) continue;
    const r = Object.fromEntries(COLUMNS.map((k, i) => [k, c[i]]));
    if (!r.agent) continue;
    const prs = prsOf(r.pr);
    rows.push({ agent: r.agent, status: r.status, next: r.next === "-" ? "" : r.next, pr: prs[0] ?? null, prs, project: r.project, space: r.space });
  }
  return { sweep: sweepTime(text), rows };
}

/** How old the sweep is, in words: "just now", "12 min ago", "3 h ago", "2 d ago"; "never" without one. */
export function ageText(sweep, now = Date.now()) {
  if (!sweep) return "never";
  const min = Math.max(0, Math.floor((now - sweep.getTime()) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

/** Whether the sweep is over STALE_MS old (or missing). */
export function isStale(sweep, now = Date.now()) {
  return !sweep || now - sweep.getTime() > STALE_MS;
}

/** A status word for the dot: working, blocked, done, idle, or hold. */
export function statusKind(status) {
  const s = (status ?? "").toLowerCase();
  if (/^(blocked|needs|waiting on|ask)/.test(s)) return "blocked";
  if (/^(on hold|hold|parked|paused)/.test(s)) return "hold";
  if (/^(done|merged|shipped|closed|resolved)/.test(s)) return "done";
  if (/^(working|running|in progress|started)/.test(s)) return "working";
  return "idle";
}

/** The live terminal with this name, this computer's first, or null. */
export function terminalNamed(terms, name) {
  const live = terms.filter((t) => t.name === name && t.state !== "finished");
  return live.find((t) => !t.address.includes("/")) ?? live[0] ?? null;
}

/**
 * What a click on a row does for a terminal: focus its pane, or peek at it when it has no pane. Returns
 * [command, args], or null without a terminal.
 */
export function focusCommand(term, panes) {
  if (!term) return null;
  const own = panes.find((p) => p.terminal === term.address);
  return own ? ["pane.focus", { pane: own.pane }] : ["terminal.peek", { terminal: term.address }];
}

export const DEFAULT_BOARD = "~/repos/orchestrator-vault/board.md";

/**
 * The board file: the first line of the board-path setting file, else DEFAULT_BOARD. A leading "~/" is the home folder.
 */
export function boardPath(setting, home) {
  const set = String(setting ?? "").split(/\r?\n/)[0].trim();
  const path = set || DEFAULT_BOARD;
  return path === "~" || path.startsWith("~/") ? home + path.slice(1) : path;
}

function findNode(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

/**
 * Whether the board shows in this layout tree: the "board" node is not hidden, and in a layout with a "mobile-body"
 * stack, that stack shows the board. A tree with no board node counts as shown.
 */
export function boardShown(root) {
  const board = findNode(root, "board");
  if (!board) return true;
  const body = findNode(root, "mobile-body");
  return body ? body.active === "board" : !board.hidden;
}

/**
 * The two arrangements of the board column. The layout has both: the "board-arrange" stack shows "board-stacked"
 * (the board above the review queue) or "board-side" (a row: the board and the review queue side by side). Herdr
 * cannot change a column to a row at run time. Each copy of the panel gets its arrangement in props.arrange.
 */
export const ARRANGEMENTS = {
  stacked: { child: "board-stacked", px: 340, label: "Side by side", tip: "Show the board and the review queue side by side" },
  side: { child: "board-side", px: 720, label: "Stacked", tip: "Show the review queue below the board" },
};

/** The arrangement that shows: "stacked" or "side", or null when the tree has no "board-arrange" stack. */
export function arrangement(root) {
  const stack = findNode(root, "board-arrange");
  if (!stack) return null;
  const active = stack.active ?? stack.children?.[0]?.id;
  return Object.keys(ARRANGEMENTS).find((k) => ARRANGEMENTS[k].child === active) ?? "stacked";
}

/** The commands that switch from the arrangement `from` to the other one, and give the column that one's width. */
export function arrangeCommands(from) {
  const to = ARRANGEMENTS[from === "side" ? "stacked" : "side"];
  return [["layout.select", { stack: "board-arrange", child: to.child }], ["layout.resize", { id: "board", px: to.px }]];
}
