// The team review queue as a side panel, below the board: the PRs that need review, then the approved PRs that wait
// to merge, grouped by stack and Jira key. It reads reviews.json and never writes it or takes its lock.
// The file is reviews.json in the board file's folder. To use another file, put its path on the first line of
// <app home>/reviews-path (install.sh never writes that file). reviews.config.json beside it can list owners to hide
// ("ignore_owners").
// A click on a PR's title opens its review post in Slack; a click on the second line opens the PR on GitHub. The
// first line of <app home>/reviews-slack is the channel's archive link (install.sh never writes that file). With no
// such file, or for a PR with no Slack post, the title opens the PR too.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, appHome, theme, exec, props } from "herdr";
import { reviewsPath, parseQueue, ignoreOwners, sections, age, isStale, reviewText, ciText, blockers, shortKey, dotState, DOT_TIPS, slackBase, titleLink } from "./queue.js";
import { stateColour } from "./pr-state.js";
import { openUrl } from "./open-url.js";

// HEAD is the board header's height too, so the two headers line up side by side.
const READ_MS = 5000, TICK_MS = 30000, HEAD = 40;

export default class ReviewQueue extends View {
  init(_props, cx) {
    this.text = null; this.config = null; this.missing = false; this.queue = { updated: null, prs: {} };
    this.read(cx);
    // The review-queue tool rewrites the file on every update: read it again, and draw only when it changed.
    cx.timer.every(READ_MS, (cx) => this.read(cx));
    // The update's age moves on its own.
    cx.timer.every(TICK_MS, (cx) => cx.notify());
  }

  read(cx) {
    // Mods' fs reads stay inside the app's folder, so `cat` reads the files (as markdown-files does).
    const cat = (path) => exec("cat", ["--", path]).then((r) => {
      if (r.code !== 0) throw new Error(r.stderr);
      return r.stdout;
    });
    const optional = (path) => cat(path).catch(() => "");
    Promise.all([optional(`${appHome()}/reviews-path`), optional(`${appHome()}/board-path`), optional(`${appHome()}/reviews-slack`)]).then(([own, board, slack]) => {
      const path = reviewsPath(own, board, home());
      return Promise.all([cat(path), optional(path.replace(/[^/]*$/, "reviews.config.json"))]).then(([text, config]) => {
        const base = slackBase(slack);
        if (text === this.text && config === this.config && base === this.slack && !this.missing && path === this.path) return;
        this.text = text; this.config = config; this.slack = base; this.path = path; this.missing = false;
        this.queue = parseQueue(text);
        this.ignore = ignoreOwners(config);
        cx.notify();
      }).catch(() => {
        if (this.missing && path === this.path) return;
        this.text = null; this.path = path; this.missing = true;
        this.queue = { updated: null, prs: {} };
        cx.notify();
      });
    });
  }

  render() {
    const t = theme(), now = Date.now();
    const { updated, error } = this.queue, stale = isStale(updated, now);
    const head = h_flex().flex_none().h(HEAD).px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().flex_1().font_semibold().text_size(13).text_color(t.foreground).child("Review queue"))
      .when(!this.missing && !error, (el) => el.child(h_flex().gap(6).items_center().text_size(11.5)
        .text_color(stale ? t.blocked : t.dim)
        .tooltip(updated ? `Last update ${updated.toLocaleString()}` : "The queue has no update time")
        .when(stale, (e) => e.child(div().px(6).h(18).flex().items_center().rounded(5).bg(t.blocked + "26").font_semibold().child("Stale")))
        .child(updated ? `Updated ${age(updated, now)} ago` : "Updated never")));
    let body;
    if (this.missing) body = this.empty(t, "No review queue yet", `The review-queue tool writes it to ${this.path}.`);
    else if (error) body = this.empty(t, "The review queue cannot be read", error);
    else {
      const { sections: list, prs } = sections(this.queue, this.ignore ?? []);
      body = v_flex().id("review-rows").flex_1().min_h(0).overflow_y_scroll().py(4)
        .children(list.map((s, i) => this.section(t, s, i, prs, now)));
    }
    // The board above draws no line at its foot: this one divides the two.
    // Below the board, a top border parts the two panels. Side by side, the panel's top must line up with the board's.
    return v_flex().size_full().when(props()?.arrange !== "side", (el) => el.border_t(1)).border_color(t.border).bg(t.chrome ?? t.surface).text_color(t.foreground).child(head).child(body);
  }

  empty(t, title, text) {
    return v_flex().flex_1().items_center().justify_center().gap(6).px(24)
      .child(div().text_size(13).text_color(t.muted).child(title))
      .child(div().text_center().text_size(11.5).text_color(t.dim).child(text));
  }

  section(t, s, i, prs, now) {
    return v_flex().id(`review-section-${i}`)
      .child(div().px(14).pt(i ? 8 : 4).pb(2).text_size(11).font_semibold().text_color(t.dim).child(`${s.title} (${s.count})`))
      .when(!s.groups.length, (el) => el.child(div().px(14).py(4).text_size(11.5).text_color(t.dim).child("Nothing waits for review.")))
      .children(s.groups.map((g) => g.keys.length > 1
        ? v_flex().child(div().px(14).pt(4).text_size(11.5).font_medium().text_color(t.muted).child(`${g.label} (${g.keys.length} PRs)`))
          .children(g.keys.map((k) => this.row(t, prs, k, now, true)))
        : this.row(t, prs, g.keys[0], now, false)));
  }

  row(t, prs, key, now, inGroup) {
    const pr = prs[key], stops = blockers(prs, key);
    // Every row has a dot in the board's color for the same state: red, green or yellow.
    const state = dotState(pr);
    const facts = [pr.author, age(pr.posted_at, now), reviewText(pr), ciText(pr.ci)];
    if (pr.owners_needed.length) facts.push(`owners: ${pr.owners_needed.join(", ")}`);
    const link = (el, to) => to ? el.cursor_pointer().hover((s) => s.text_color(t.accent)).tooltip(to.tip).on_click(() => openUrl(to.url)) : el;
    const github = pr.url ? { url: pr.url, tip: pr.url } : null;
    return v_flex().id(`review-${key}`).mx(6).px(8).py(4).gap(1).rounded(6).when(inGroup, (el) => el.ml(18))
      .child(h_flex().gap(8).items_center().min_w(0)
        .child(div().id(`review-dot-${key}`).size(7).flex_none().rounded(4).bg(stateColour(state, t)).tooltip(DOT_TIPS[state]))
        .child(link(div().id(`review-title-${key}`).flex_1().min_w(0).truncate().text_size(12.5).font_medium().text_color(t.foreground).child(pr.title), titleLink(pr, this.slack))))
      // The second line opens the PR on GitHub; its repo#number looks like a link.
      .child(link(h_flex().id(`review-pr-${key}`).pl(15).min_w(0).text_size(11).text_color(t.dim)
        .child(div().flex_none().when(Boolean(github), (el) => el.text_color(t.accent).underline()).child(shortKey(key)))
        .child(div().flex_1().min_w(0).truncate().child(` · ${facts.join(" · ")}`)), github))
      .when(stops.length > 0, (el) => el.child(div().pl(15).truncate().text_size(11).text_color(t.blocked).child(stops.join(", "))));
  }
}
