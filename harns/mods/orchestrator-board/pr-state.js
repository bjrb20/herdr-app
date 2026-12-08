/**
 * A pull request's state for a coloured pill or dot, from `gh pr view --json` output, and the colour of each state.
 * The board and the review queue use the same copy of this file, so the two panels match.
 * This file has no herdr import, so node tests can load it.
 */

export const GH_FIELDS = "state,isDraft,reviewDecision,mergeable,statusCheckRollup,title,baseRefName,headRefName";

/** Each state with its words and colour name, worst first: a stack shows its worst state. */
export const STATES = [
  ["conflict", "merge conflict", "red"],
  ["failed", "CI failed", "red"],
  ["changes", "changes requested", "red"],
  ["unknown", "state unknown", "grey"],
  ["running", "CI running", "amber"],
  ["pending", "review pending", "yellow"],
  ["draft", "draft", "grey"],
  ["approved", "approved", "green"],
  ["closed", "closed", "grey"],
  ["merged", "merged", "purple"],
].map(([key, label, colour], rank) => ({ key, label, colour, rank }));
const BY_KEY = Object.fromEntries(STATES.map((s) => [s.key, s]));

export const stateLabel = (key) => (BY_KEY[key] ?? BY_KEY.unknown).label;

const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "ERROR"]);
const PENDING_STATUS = new Set(["PENDING", "EXPECTED"]);

/**
 * CI from a statusCheckRollup: "red", "running", "green" or "none". Only the latest run of each workflow and check
 * counts, so an old failed run does not stay red after a new run.
 */
export function ciRollup(checks) {
  const latest = new Map();
  for (const c of Array.isArray(checks) ? checks : []) {
    const status = c?.__typename === "StatusContext";
    const name = status ? c.context : c?.name, started = status ? "" : c?.startedAt ?? "";
    const id = `${c?.workflowName ?? ""}\u0000${name ?? ""}`;
    if (!latest.has(id) || started >= latest.get(id).started) latest.set(id, { c, started });
  }
  if (!latest.size) return "none";
  let failing = false, pending = false;
  for (const { c } of latest.values()) {
    if (c.__typename === "StatusContext") {
      pending ||= PENDING_STATUS.has(c.state);
      failing ||= FAILED.has(c.state);
    } else {
      pending ||= c.status !== "COMPLETED";
      failing ||= FAILED.has(c.conclusion);
    }
  }
  return failing ? "red" : pending ? "running" : "green";
}

/** One PR's state from its gh view; "unknown" when there is none (gh failed). */
export function prState(view) {
  if (!view || typeof view !== "object") return "unknown";
  if (view.state === "MERGED") return "merged";
  if (view.state === "CLOSED") return "closed";
  if (view.isDraft) return "draft";
  if (view.mergeable === "CONFLICTING") return "conflict";
  const ci = ciRollup(view.statusCheckRollup);
  if (ci === "red") return "failed";
  if (view.reviewDecision === "CHANGES_REQUESTED") return "changes";
  if (ci === "running") return "running";
  if (view.reviewDecision === "APPROVED") return "approved";
  return "pending";
}

/** Every fact the one colour hides, for the tooltip: "approved · CI running". */
export function stateFacts(view) {
  if (!view || typeof view !== "object") return stateLabel("unknown");
  if (view.state === "MERGED" || view.state === "CLOSED") return stateLabel(prState(view));
  const review = { APPROVED: "approved", CHANGES_REQUESTED: "changes requested" }[view.reviewDecision] ?? "review pending";
  const ci = { red: "CI failed", running: "CI running", green: "CI passed", none: "no CI" }[ciRollup(view.statusCheckRollup)];
  return [view.isDraft && "draft", review, ci, view.mergeable === "CONFLICTING" && "merge conflict"].filter(Boolean).join(" · ");
}

/** The worst of some states (the first in STATES). */
export function worstState(keys) {
  const ranked = keys.map((k) => BY_KEY[k] ?? BY_KEY.unknown).sort((a, b) => a.rank - b.rank);
  return ranked[0]?.key ?? "unknown";
}

/**
 * The PRs of a stack from bottom to top: each PR's base is the head of the one below. Items are {base, head}. When
 * the branches do not make one whole chain (a missing view, a merged PR, two repos), the given order stays.
 */
export function stackOrder(items) {
  if (items.length < 2 || items.some((i) => !i.base || !i.head)) return items;
  const heads = new Map(items.map((i) => [i.head, i]));
  if (heads.size !== items.length) return items;
  const bottoms = items.filter((i) => !heads.has(i.base));
  if (bottoms.length !== 1) return items;
  const above = new Map(items.map((i) => [i.base, i]));
  const out = [bottoms[0]];
  while (out.length < items.length) {
    const next = above.get(out.at(-1).head);
    if (!next || out.includes(next)) return items;
    out.push(next);
  }
  return out;
}

const FIXED = { green: "#3fb950", red: "#f85149", amber: "#db8b0b", yellow: "#e3c341", purple: "#a371f7" };
export const GREEN = FIXED.green;

/** The hue of "#rrggbb" in degrees, or null for a grey or a bad colour. */
function hue(colour) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(colour ?? "");
  if (!m) return null;
  const [r, g, b] = m.slice(1).map((h) => parseInt(h, 16) / 255);
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (max === 0 || d / max < 0.2) return null;
  const h = max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  return (h + 360) % 360;
}

/** The theme colour when its hue is in [from, to] (wrapping past 360), else the fixed colour. */
function themed(colour, from, to, fixed) {
  const h = hue(colour);
  if (h === null) return fixed;
  return (from <= to ? h >= from && h <= to : h >= from || h <= to) ? colour : fixed;
}

/** The theme's green (its ANSI colour 2) when that colour is a green; else GREEN. Some themes have no green there. */
export const greenOf = (ansi2) => themed(ansi2, 75, 170, FIXED.green);

/**
 * A state's colour for this theme, or null for grey (draw it as a plain pill). Green and red come from the theme's
 * ANSI colours, and amber from its "working" colour, when those are the right hue. Yellow and purple are fixed.
 */
export function stateColour(key, t = {}) {
  const name = (BY_KEY[key] ?? BY_KEY.unknown).colour;
  if (name === "green") return greenOf(t.ansi2);
  if (name === "red") return themed(t.ansi1, 340, 20, FIXED.red);
  if (name === "amber") return themed(t.working, 20, 42, FIXED.amber);
  return FIXED[name] ?? null;
}
