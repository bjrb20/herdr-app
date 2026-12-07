// Open a link from the focused terminal. On macOS, Herdr opens links only
// on a plain Cmd+click; when Karabiner adds Ctrl to Cmd, the click becomes a
// right click. This popup lists the URLs in the focused terminal's screen and
// recent history, newest first. Up/Down and Enter, or a click, open one in the
// browser; Shift+Enter copies it. Esc closes.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { focused, hc, exec, theme, props, closeOverlay, checking } from "herdr";

const URL_RE = /\bhttps?:\/\/[^\s<>"'`│|]+/g;
const TAIL = /[.,;:!?)\]}>]+$/;
const CONT = /^[^\s<>"'`│|]+/;

// URLs in `text`, newest (lowest on screen) first, no repeats. A URL that
// fills its line to the terminal's width goes on in the next line's first word.
export function findUrls(text) {
  const lines = text.split("\n").map((l) => l.replace(/\s+$/, ""));
  const width = Math.max(0, ...lines.map((l) => l.length));
  const found = [];
  lines.forEach((line, i) => {
    for (const m of line.matchAll(URL_RE)) {
      let url = m[0];
      let j = i;
      while (m.index + m[0].length === line.length && lines[j].length >= width - 1 && j + 1 < lines.length) {
        const next = lines[j + 1].trimStart().match(CONT);
        if (!next) break;
        url += next[0];
        j++;
        if (lines[j].trimStart().length !== next[0].length) break;
      }
      found.push(url.replace(TAIL, ""));
    }
  });
  return [...new Set(found.reverse())];
}

export default class Links extends View {
  init(_props, cx) {
    this.urls = null;
    this.error = null;
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(300, () => this.handle.focus());
    const term = focused()?.terminal;
    if (!term) { this.urls = []; this.error = "No terminal has focus."; return; }
    cx.spawn(async (cx) => {
      try {
        const r = await hc(["read", term, "--lines", "500", "--json"]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || `hc read failed (${r.code})`);
        this.urls = findUrls(JSON.parse(r.stdout).text ?? "");
      } catch (e) {
        this.urls = [];
        this.error = String(e.message ?? e);
      }
      cx.notify();
    });
  }

  close() {
    closeOverlay(props().overlay);
  }

  open(url, copy) {
    if (!url) return;
    this.close();
    if (checking()) return;
    if (copy) exec("sh", ["-c", 'printf %s "$1" | pbcopy', "sh", url]);
    else exec("open", [url]);
  }

  render() {
    const t = theme();
    const urls = this.urls ?? [];
    this.at = Math.max(0, Math.min(this.at, urls.length - 1));
    const note = this.error ?? (this.urls === null ? "Reading the terminal…" : urls.length ? null : "No links in this terminal.");
    return v_flex()
      .id("links")
      .track_focus(this.handle)
      .w_full()
      .min_h(0)
      .p(18)
      .gap(10)
      .bg(t.popover)
      .text_size(13)
      .on_key_down((e, cx) => {
        const k = e.key;
        if (k === "escape") return this.close();
        if (k === "enter") return this.open(urls[this.at], e.modifiers.shift);
        if (k === "down" && urls.length) this.at = (this.at + 1) % urls.length;
        else if (k === "up" && urls.length) this.at = (this.at + urls.length - 1) % urls.length;
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child("Open link"))
        .child(div().text_size(11).text_color(t.dim).child("Enter opens · Shift+Enter copies · Esc")))
      .child(v_flex().id("links-list").flex_1().min_h(0).overflow_y_scroll().gap(2)
        .when(note !== null, (el) => el.child(div().px(10).py(6).text_color(t.dim).child(note)))
        .children(urls.map((url, i) => h_flex()
          .id(`link-${i}`)
          .px(10)
          .h(30)
          .flex_none()
          .items_center()
          .rounded(7)
          .cursor_pointer()
          .text_color(i === this.at ? t.foreground : t.muted)
          .when(i === this.at, (el) => el.bg(t.hover))
          .hover((s) => s.bg(t.hover))
          .on_click(() => this.open(url, false))
          .child(div().flex_1().truncate().child(url)))));
  }
}
