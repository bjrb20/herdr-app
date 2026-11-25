import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { agents, terminals, focused, layout, layouts, run, theme, shared } from "herdr";
import { TAP, barState, barControls, chatAgentOf, find } from "./bar.js";
import { SETTLE_MS, layoutFor, MOBILE } from "./width-switch.js";

/** A terminal's name for the bar: its core name, else its program's, else its address. */
const nameOf = (address) => {
  const term = terminals().find((x) => x.address === address);
  return term?.name || term?.program?.name || address || "";
};

/**
 * The phone layout's top bar: the agent list button, the focused agent's name, and the Chat | Terminal switch, each a
 * tap target of at least 44 px. It is as wide as the window, so it also switches back to the desktop layout when the
 * window grows past the line in width-switch.js.
 */
export default class MobileBar extends View {
  init(_props, cx) {
    this.width = 0;
    cx.timer.every(250, () => this.checkWidth());
  }

  /** Records the bar's width, which is the window's, and when it last changed (see checkWidth). */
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
    const mine = shared("layout") === MOBILE && Boolean(find(layout(), "mobile-bar"));
    if (mine && !this.shown) this.widthSince = Date.now();
    this.shown = mine;
    if (!this.width || !mine) return;
    if (Date.now() - (this.widthSince ?? 0) < SETTLE_MS) return;
    const to = layoutFor(MOBILE, this.width, layouts(), shared("harness.mobile-auto") !== false);
    if (!to) return;
    this.widthSince = Date.now();
    run("layout.switch", { name: to });
  }

  render() {
    const t = theme();
    // fork: Chat | Terminal is per pane; a chat pane's agent counts as the focused one.
    const chatAgent = chatAgentOf(shared("herdr-chat.panes"), focused()?.pane);
    const state = barState(layout(), chatAgent);
    const address = chatAgent ?? focused()?.agent;
    const agent = agents().find((a) => a.address === address);
    const controls = barControls({ ...state, canChat: Boolean(agent) && shared("herdr-chat.chat") !== false });
    const title = state.board ? "Orchestrator board" : state.drawer ? "Agents" : agent ? nameOf(agent.address) : nameOf(focused()?.terminal);
    const button = (c, round) => h_flex().id(`mobile-${c.id}`).w(c.w).h(c.h).flex_none().gap(6).items_center().justify_center()
      .rounded(round).text_size(14)
      .when(c.on && c.id !== "menu", (el) => el.bg(t.selected).text_color(t.accent))
      .when(!c.on || c.id === "menu", (el) => el.text_color(c.enabled === false ? t.dim : t.foreground))
      .when(Boolean(c.command), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); run(...c.command); cx.notify(); }))
      .tooltip(c.label)
      .child(svg(`mods/harns-mobile/icons/${c.icon}.svg`).size(18).flex_none())
      .when(c.id !== "menu" && c.id !== "board", (el) => el.child(c.label));
    const [menu, ...rest] = controls;
    const parts = rest.filter((c) => c.id !== "board"), board = rest.find((c) => c.id === "board");
    return h_flex().id("mobile-bar-root").size_full().px(6).gap(6).items_center().bg(t.chrome ?? t.surface)
      .border_b(1).border_color(t.border)
      .on_size_change((size, cx) => this.watchWidth(size.width, cx))
      .child(button(menu, 10))
      .child(div().flex_1().min_w(0).truncate().text_size(15).font_semibold().text_color(t.foreground).child(title))
      .when(parts.length > 0, (el) => el.child(h_flex().flex_none().h(TAP).rounded(12).border_1().border_color(t.border)
        .overflow_hidden().children(parts.map((c) => button(c, 0)))))
      .when(Boolean(board), (el) => el.child(button(board, 10)));
  }
}
