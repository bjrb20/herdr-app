// The orchestrator's board as a side panel: one row per agent (its status and what comes next, its PR as a link), and
// how old the last sweep is. It reads board.md and never writes it.
// The file is ~/repos/orchestrator-vault/board.md. To use another file, put its path on the first line of
// <app home>/board-path (install.sh never writes that file).
// props: { sheet: true } in harns-mobile, where it is a full-width sheet with 44 px rows.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, appHome, theme, terminals, panes, run, props, exec } from "herdr";
import { parseBoard, ageText, isStale, statusKind, terminalNamed, focusCommand, boardPath } from "./board.js";
import { openUrl } from "./open-url.js";

const READ_MS = 5000, TICK_MS = 30000, TAP = 44;

export default class OrchestratorBoard extends View {
  init(_props, cx) {
    this.text = null; this.missing = false; this.board = { sweep: null, rows: [] };
    this.read(cx);
    // The orchestrator rewrites the file on every sweep: read it again, and draw only when it changed.
    cx.timer.every(READ_MS, (cx) => this.read(cx));
    // The sweep's age moves on its own.
    cx.timer.every(TICK_MS, (cx) => cx.notify());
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
        if (text === this.text && !this.missing && path === this.path) return;
        this.text = text; this.path = path; this.missing = false;
        this.board = parseBoard(text);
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
    const head = h_flex().flex_none().h(sheet ? TAP : 40).px(14).gap(8).items_center().border_b(1).border_color(t.border)
      // The phone bar above the sheet already names it.
      .child(div().flex_1().font_semibold().text_size(13).text_color(t.foreground).child(sheet ? "" : "Board"))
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
        .when(Boolean(pr), (el) => el.child(this.prLink(t, pr, i, sheet))))
      .when(Boolean(r.next), (el) => el.child(div().pl(15).truncate().text_size(11.5).text_color(t.dim).child(`Next: ${r.next}`)));
  }

  prLink(t, pr, i, sheet) {
    const link = div().id(`board-pr-${i}`).flex_none().px(6).h(sheet ? 32 : 20).flex().items_center().rounded(5)
      .text_size(11.5).border_1().border_color(t.border).child(pr.text);
    if (!pr.url) return link.text_color(t.dim);
    return link.text_color(t.accent).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(pr.url)
      .on_click((_e, cx) => { cx.stop_propagation(); openUrl(pr.url); });
  }
}
