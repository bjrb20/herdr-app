// One header-style row that switches the window to another layout.
// props: { to: "<layout name>", label: "<text>", icon: "columns" | "rows" }.
// The stacked layout points it at the side-by-side one, and back.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { props, run, theme, layout } from "herdr";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Same rule as the spaces list: a sidebar under 160px is a rail, icon only.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

export default class ViewToggle extends View {
  render() {
    const t = theme();
    const { to = "main-wide", label = "Side by side", icon = "columns" } = props() ?? {};
    const rail = narrow();
    return h_flex().size_full().bg(t.chrome).px(8).items_center()
      .child(h_flex().id("view-toggle").flex_1().h(28).gap(8).px(8).items_center().rounded(6)
        .text_size(12.5).text_color(t.dim)
        .when(rail, el => el.justify_center().px(0))
        .hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => run("layout.switch", { name: to }))
        .child(svg(`mods/view-toggle/${icon}.svg`).size(14).flex_none())
        .when(!rail, el => el.child(div().truncate().child(label))));
  }
}
