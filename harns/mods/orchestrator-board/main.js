// The orchestrator's board as a side panel: one row per agent (its status and what comes next, its PR as a link), and
// how old the last sweep is. It reads board.md and never writes it.
// The file is ~/repos/orchestrator-vault/board.md. To use another file, put its path on the first line of
// <app home>/board-path (install.sh never writes that file).
// Each PR pill shows the PR's state in colour, from `gh pr view` (in the background, at most every 2 minutes, and
// only while the board shows). A cell with several PRs is a stack: one pill for the whole stack, and one line for
// each PR below the row.
// A button at the top switches the board column between stacked (the review queue below the board) and side by side.
// props: { sheet: true } in harns-mobile, where it is a full-width sheet with 44 px rows. props: { arrange } names the
// arrangement this copy is in: "stacked" or "side".

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, appHome, theme, terminals, panes, run, props, exec, layout, checking, window as appWindow } from "herdr";
import { parseBoard, ageText, isStale, statusKind, terminalNamed, focusCommand, boardPath, boardShown, arrangement, arrangeCommands, ARRANGEMENTS } from "./board.js";
import { GH_FIELDS, prState, stateFacts, stateLabel, worstState, stackOrder, stateColour } from "./pr-state.js";
import { openUrl } from "./open-url.js";

// HEAD is the review queue header's height too, so the two headers line up side by side.
const READ_MS = 5000, TICK_MS = 30000, TAP = 44, HEAD = 40, PR_MS = 2 * 60 * 1000, GH_TIMEOUT = 20000, GH_AT_ONCE = 3;

// gh pr view results by URL, shared by every copy of the panel: {at, view}. view is null when gh failed (a grey pill);
// it is tried again after PR_MS.
const views = new Map(), waiting = [], asked = new Set();
let running = 0;

function ask(url, done) {
  if (asked.has(url)) return;
  asked.add(url); waiting.push([url, done]); pump();
}

function pump() {
  while (running < GH_AT_ONCE && waiting.length) {
    const [url, done] = waiting.shift();
    running++;
    exec("gh", ["pr", "view", url, "--json", GH_FIELDS], { timeout: GH_TIMEOUT })
      .then((r) => (r.code === 0 ? JSON.parse(r.stdout) : null)).catch(() => null)
      .then((view) => {
        views.set(url, { at: Date.now(), view: view && typeof view === "object" ? view : null });
        running--; asked.delete(url); pump(); done();
      });
  }
}

const viewOf = (url) => views.get(url)?.view ?? null;

export default class OrchestratorBoard extends View {
  init(_props, cx) {
    this.text = null; this.missing = false; this.board = { sweep: null, rows: [] };
    this.read(cx);
    // The orchestrator rewrites the file on every sweep: read it again, and draw only when it changed.
    cx.timer.every(READ_MS, (cx) => this.read(cx));
    // The sweep's age moves on its own.
    cx.timer.every(TICK_MS, (cx) => cx.notify());
  }

  /** Ask gh about each PR on the board with no result from the last PR_MS: new PRs at once, the rest every PR_MS. */
  refreshPrs(cx) {
    if (checking() || appWindow()?.visible === false) return;
    // The copy in the arrangement that does not show asks nothing.
    const root = layout(), mine = props()?.arrange;
    if (!boardShown(root) || (mine && arrangement(root) && arrangement(root) !== mine)) return;
    const now = Date.now();
    for (const r of this.board.rows) for (const pr of r.prs ?? []) {
      if (!pr.url || !/\/pull\/\d+$/.test(pr.url)) continue;
      const seen = views.get(pr.url);
      if (!seen || now - seen.at > PR_MS) ask(pr.url, () => cx.notify());
    }
  }

  read(cx) {
    // Mods' fs reads stay inside the app's folder, so `cat` reads the files (as markdown-files does).
    const cat = (path) => exec("cat", ["--", path]).then((r) => {
      if (r.code !== 0) throw new Error(r.stderr);
      return r.stdout;
    });
    cat(`${appHome()}/board-path`).catch(() => "").then((setting) => {
      const path = boardPath(setting, home());
      return cat(path).then((text) => {
        if (text === this.text && !this.missing && path === this.path) return this.refreshPrs(cx);
        this.text = text; this.path = path; this.missing = false;
        this.board = parseBoard(text);
        this.refreshPrs(cx);
        cx.notify();
      }).catch(() => {
        if (this.missing && path === this.path) return;
        this.text = null; this.path = path; this.missing = true;
        this.board = { sweep: null, rows: [] };
        cx.notify();
      });
    });
  }

  render() {
    const t = theme(), sheet = Boolean(props()?.sheet), now = Date.now();
    const { sweep, rows } = this.board, stale = isStale(sweep, now);
    const head = h_flex().flex_none().h(sheet ? TAP : HEAD).px(14).gap(8).items_center().border_b(1).border_color(t.border)
      // The phone bar above the sheet already names it.
      .child(div().flex_1().font_semibold().text_size(13).text_color(t.foreground).child(sheet ? "" : "Board"))
      .when(Boolean(ARRANGEMENTS[props()?.arrange]) && !sheet, (el) => el.child(this.arrangeButton(t, props().arrange)))
      .when(!this.missing, (el) => el.child(h_flex().gap(6).items_center().text_size(11.5)
        .text_color(stale ? t.blocked : t.dim)
        .tooltip(sweep ? `Last sweep ${sweep.toLocaleString()}` : "The board has no sweep time")
        .when(stale, (e) => e.child(div().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").font_semibold().child("Stale")))
        .child(`Swept ${ageText(sweep, now)}`)));
    const body = this.missing ? this.empty(t, "No board yet", `The orchestrator writes it to ${this.path}.`)
      : !rows.length ? this.empty(t, "Nothing on the board", "The orchestrator lists its agents here after a sweep.")
      : v_flex().id("board-rows").flex_1().min_h(0).overflow_y_scroll().py(4).children(rows.map((r, i) => this.row(t, r, i, sheet)));
    return v_flex().size_full().bg(t.chrome ?? t.surface).text_color(t.foreground).child(head).child(body);
  }

  /** The button that switches the arrangement. Its label names the arrangement that a click gives. */
  arrangeButton(t, from) {
    const a = ARRANGEMENTS[from];
    return div().id("board-arrange-button").flex_none().px(6).h(20).flex().items_center().rounded(5).border_1()
      .border_color(t.border).text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip(a.tip).child(a.label)
      .on_click((_e, cx) => { cx.stop_propagation(); for (const c of arrangeCommands(from)) run(...c); });
  }

  empty(t, title, text) {
    return v_flex().flex_1().items_center().justify_center().gap(6).px(24)
      .child(div().text_size(13).text_color(t.muted).child(title))
      .child(div().text_center().text_size(11.5).text_color(t.dim).child(text));
  }

  row(t, r, i, sheet) {
    const term = terminalNamed(terminals(), r.agent);
    const go = focusCommand(term, panes());
    const kind = statusKind(r.status);
    const dot = { working: t.working, blocked: t.blocked, done: t.done, hold: t.dim, idle: t.idle ?? t.dim }[kind] ?? t.dim;
    const pr = r.pr;
    // A stack's PRs from bottom to top, when gh gave their branches; else in the board's order.
    const stack = r.prs.length > 1
      ? stackOrder(r.prs.map((p) => ({ ...p, base: viewOf(p.url)?.baseRefName, head: viewOf(p.url)?.headRefName }))) : [];
    return v_flex().id(`board-row-${i}`).mx(6).px(8).py(6).gap(2).rounded(6).when(sheet, (el) => el.min_h(TAP).justify_center())
      .when(Boolean(go), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => {
        run(...go);
        if (sheet) run("layout.select", { stack: "mobile-body", child: "chat-view" });
      }))
      .tooltip(go ? `Show ${r.agent}` : `No terminal named ${r.agent}`)
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(div().size(7).flex_none().rounded(4).bg(dot))
        .child(div().flex_none().max_w(160).truncate().text_size(12.5).font_medium()
          .text_color(go ? t.foreground : t.muted).child(r.agent))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(r.status || ""))
        .when(r.prs.length === 1, (el) => el.child(this.prLink(t, pr, `board-pr-${i}`, sheet)))
        .when(r.prs.length > 1, (el) => el.child(this.stackLink(t, stack, i, sheet))))
      .when(Boolean(r.next), (el) => el.child(div().pl(15).truncate().text_size(11.5).text_color(t.dim).child(`Next: ${r.next}`)))
      .when(r.prs.length > 1, (el) => el.child(v_flex().pl(15).pt(2).gap(5).children(stack.map((p, j) => h_flex().gap(6).items_center().min_w(0)
        .child(this.prLink(t, p, `board-pr-${i}-${j}`, sheet))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(viewOf(p.url)?.title ?? ""))))));
  }

  /** A pill in the colour of its state: one PR (#N), or a stack (its worst state). Grey when the state is unknown. */
  pill(t, { id, text, url, state, tip, sheet }) {
    const colour = stateColour(state, t);
    const link = div().id(id).flex_none().px(6).h(sheet ? 32 : 20).flex().items_center().rounded(5).text_size(11.5).border_1()
      .border_color(colour ?? t.border).when(Boolean(colour), (el) => el.bg(colour + "1f")).child(text).tooltip(tip);
    if (!url) return link.text_color(t.dim);
    return link.text_color(colour ?? t.dim).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => { cx.stop_propagation(); openUrl(url); });
  }

  prLink(t, pr, id, sheet) {
    if (!pr.url || !/\/pull\/\d+$/.test(pr.url)) return this.pill(t, { id, text: pr.text, url: pr.url, state: "unknown", tip: pr.url ?? pr.text, sheet });
    const view = viewOf(pr.url), state = prState(view);
    return this.pill(t, { id, text: pr.text, url: pr.url, state, tip: `${pr.url}\n${stateFacts(view)}`, sheet });
  }

  /** The stack pill: "stack (N)" in the worst state's colour. GitHub has no web page for a stack, so it opens the bottom PR. */
  stackLink(t, stack, i, sheet) {
    const state = worstState(stack.map((p) => prState(viewOf(p.url))));
    const tip = `A stack of ${stack.length} PRs. Worst state: ${stateLabel(state)}. Opens the bottom PR, ${stack[0].text}.`;
    return this.pill(t, { id: `board-stack-${i}`, text: `stack (${stack.length})`, url: stack[0].url, state, tip, sheet });
  }
}
