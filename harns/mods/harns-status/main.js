import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, agents, panes, focused, theme, run, window, shared, layout, layouts } from "herdr";

import MachineData from "./machine-data.js";
import { current } from "./usage.js";
import { pullRequest } from "./pull-request.js";
import { openUrl } from "./open-url.js";
import { SETTLE_MS, layoutFor, desktopWidth, DESKTOP } from "./width-switch.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

export default class WorkspaceStatus extends MachineData {
  /** Redraws the bar once a second, for the shown machine, folder, branch and its open PR. */
  init(props, cx) {
    super.init(props, cx);
    if (shared("harness.status") === false) run("layout.hide", { id: "status" });
    cx.timer.every(1000, cx => cx.notify());
    cx.timer.every(250, () => this.checkWidth());
  }

  /**
   * fork: records the status bar's width and when it last changed. The bar spans the work column, so its width plus the
   * sidebar's is the window's (see checkWidth).
   */
  watchWidth(width, cx) {
    if (width === this.width) return;
    this.width = width;
    this.widthSince = Date.now();
    cx.notify();
  }

  /**
   * Switches layout once the window's width has held past a line for SETTLE_MS. A timer started in init calls it: one
   * armed from a size report never fired after a layout switch. A view shown again waits SETTLE_MS too, for a fresh
   * size report in place of the width it had when its layout last showed.
   */
  checkWidth() {
    const mine = shared("layout") === DESKTOP && Boolean(find(layout(), "status"));
    if (mine && !this.shown) this.widthSince = Date.now();
    this.shown = mine;
    if (!this.width || !mine) return;
    if (Date.now() - (this.widthSince ?? 0) < SETTLE_MS) return;
    const to = layoutFor(DESKTOP, desktopWidth(this.width, find(layout(), "sidebar")), layouts(), shared("harness.mobile-auto") !== false);
    if (!to) return;
    this.widthSince = Date.now();
    run("layout.switch", { name: to });
  }

  render() {
    const t = theme();
    const all = spaces();
    const space = all.find(s => s.active);
    const machine = space?.machine ?? null;
    const machineOf = new Map(all.map(s => [s.id, s.machine]));
    const list = agents().filter(a => machineOf.get(a.space) === machine);
    const needs = list.filter(a => a.status === "blocked").length;
    const focus = focused();
    const allPanes = panes();
    const pane = allPanes.find(p => p.pane === focus?.pane) ?? allPanes.find(p => p.focused);
    const cwd = focus?.cwd ?? pane?.cwd ?? space?.folder;
    const folder = String(cwd ?? "").replace(/[\\/]+$/, "").split(/[\\/]/).at(-1) ?? "";
    const branch = pane?.branch ?? space?.branch ?? null;
    const pr = pullRequest(machine, cwd, branch);
    const usage = shared('machine.usage') ?? {};
    const clock = epoch => new Date(epoch * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const usageGroup = name => {
      const bar = (label, windowName, opacity) => {
        const limit = current(usage[name]?.[windowName]);
        const known = Number.isFinite(limit?.used);
        const percent = known ? limit.used : 0;
        return h_flex().flex_none().gap(4).items_center()
          .tooltip(`${name} ${label}: ${known ? `${Math.round(percent)}% used` : `unavailable${usage[name]?.error ? ` · ${usage[name].error.toLowerCase()}` : ''}`}${limit?.resetsAt ? ` · resets ${clock(limit.resetsAt)}` : ''}`)
          .child(div().w(14).flex_none().text_size(9).text_color(t.dim).child(label))
          .child(div().w(44).h(4).rounded(2).bg(t.border)
            .when(known, el => el.child(div().w(`${percent}%`).h(4).rounded(2).bg(percent > 90 ? '#d88179' : t.accent).opacity(percent > 90 ? 1 : opacity))));
      };
      const weekly = this.usageHover === name;
      return h_flex().id(`bottom-usage-${name.toLowerCase()}`).flex_none().gap(8).items_center()
        .on_hover((on, cx) => {
          if (on) this.usageHover = name;
          else if (this.usageHover === name) this.usageHover = null;
          cx.notify();
        })
        .child(svg(name === 'Claude' ? 'icons/claude.svg' : 'brand-assets/chatgpt-knot.svg').size(14).flex_none().text_color(t.muted))
        .child(weekly ? bar('7d', 'sevenDay', 0.5) : bar('5h', 'fiveHour', 1));
    };
    const label = (icon, text) => h_flex().gap(6).items_center().child(svg(`mods/harns-status/icons/${icon}.svg`).size(13)).child(text);
    const pull = pr && h_flex().id("bottom-pr").min_w(0).gap(6).items_center().px(5).h(20).rounded(5).cursor_pointer()
      .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(`#${pr.number} ${pr.title} · open on GitHub`)
      .on_click(() => openUrl(pr.url))
      .child(svg("mods/harns-status/icons/git-pull-request.svg").size(13).flex_none().text_color(t.accent))
      .child(div().flex_none().text_color(t.foreground).child(`#${pr.number}`))
      .child(div().min_w(0).max_w(320).truncate().child(pr.title));
    return h_flex().id("status-root").size_full().px(14).gap(16).items_center().bg(t.surface).text_size(11.8).text_color(t.muted)
      .on_size_change((size, cx) => this.watchWidth(size.width, cx))
      .child(label(space?.machine ? "hard-drive" : "monitor", space?.machine ?? shared("machine.local-label") ?? "This computer"))
      .when(Boolean(folder), el => el.child(label("folder", folder)))
      .when(Boolean(branch), el => el.child(label("branch", branch)))
      .when(Boolean(pull), el => el.child(pull))
      .when(needs > 0, el => el.child(div().text_color(t.blocked).child(`${needs} needs you`)))
      .child(div().flex_1())
      .child(h_flex().flex_none().gap(18).items_center()
        .when(shared("harness.quota.claude") !== false, el => el.child(usageGroup('Claude')))
        .when(shared("harness.quota.codex") !== false, el => el.child(usageGroup('Codex'))))
      .when(shared("harness.commands-hint") !== false, el => el.child(div().id("palette").text_color(t.dim).on_click(() => run("app.palette")).child(`${window()?.platform === "macos" ? "⌘" : "Ctrl"} Shift P  commands`)));
  }
}
