/**
 * The team review queue (reviews.json, written by a review-queue tool): which PRs wait for review and which wait to
 * merge, grouped as its summary render groups them. Read-only here.
 * This file has no herdr import, so node tests can load it.
 *
 * reviews.json: { last_updated: "YYYY-MM-DDTHH:MM:SSZ" | null, prs: { "org/repo#N": pr }, removed: [...] }
 * pr: { url, title, author, posted_at, draft, jira, review_decision, approvals[], changes_requested[], ci: {state,
 * failing[]}, mergeable, merge_state, owners_needed[], base, head, slack_ts }
 */

export const STALE_MS = 30 * 60 * 1000;
export const DEFAULT_BOARD = "~/repos/orchestrator-vault/board.md";

const DECISIONS = { APPROVED: "approved", CHANGES_REQUESTED: "changes requested", REVIEW_REQUIRED: "review required" };

/** The first line of a setting file, with a leading "~/" as the home folder; "" when there is none. */
function settingPath(setting, home) {
  const path = String(setting ?? "").split(/\r?\n/)[0].trim();
  return path === "~" || path.startsWith("~/") ? home + path.slice(1) : path;
}

/**
 * The reviews.json path: the first line of the reviews-path setting file, else reviews.json in the folder of the
 * board file (the board-path setting, else the board default).
 */
export function reviewsPath(reviewsSetting, boardSetting, home) {
  const own = settingPath(reviewsSetting, home);
  if (own) return own;
  const board = settingPath(boardSetting, home) || settingPath(DEFAULT_BOARD, home);
  const cut = board.lastIndexOf("/");
  return `${cut < 0 ? "." : board.slice(0, cut) || "/"}/reviews.json`;
}

/**
 * The Slack channel's archive link from the first line of the reviews-slack setting file, with no "/" at the end; ""
 * when there is none. reviews.json has only each post's ts, and the repo holds no workspace link.
 */
export function slackBase(setting) {
  const line = String(setting ?? "").split(/\r?\n/)[0].trim().replace(/\/+$/, "");
  return /^https:\/\/[^\s/]+\/archives\/[A-Z0-9]+$/.test(line) ? line : "";
}

/** The permalink of a PR's Slack review post, as the review-queue tool makes it, or null. */
export function slackUrl(pr, base) {
  return base && /^\d+\.\d+$/.test(pr.slack_ts ?? "") ? `${base}/p${pr.slack_ts.replace(".", "")}` : null;
}

/** Where a click on a row's title goes: the Slack review post, else the PR on GitHub. */
export function titleLink(pr, base) {
  const slack = slackUrl(pr, base);
  if (slack) return { url: slack, tip: "Open the review post in Slack" };
  return pr.url ? { url: pr.url, tip: `${pr.url}\nNo Slack post: opens the PR` } : null;
}

/** A UTC time "YYYY-MM-DDTHH:MM:SSZ" as a Date, or null. */
export function utc(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/.exec(s ?? "");
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

/** One PR with every field the panel reads, as the tool's load() fills missing ones. */
function normal(pr) {
  const ci = pr.ci && typeof pr.ci === "object" ? pr.ci : {};
  return {
    url: typeof pr.url === "string" ? pr.url : null, title: String(pr.title ?? ""), author: pr.author || null,
    posted_at: typeof pr.posted_at === "string" ? pr.posted_at : null, draft: Boolean(pr.draft), jira: pr.jira || null,
    review_decision: pr.review_decision || null, approvals: list(pr.approvals), changes_requested: list(pr.changes_requested),
    ci: { state: typeof ci.state === "string" ? ci.state : "none", failing: list(ci.failing) },
    mergeable: pr.mergeable || null, merge_state: pr.merge_state || null, owners_needed: list(pr.owners_needed),
    base: pr.base || null, head: pr.head || null, slack_ts: typeof pr.slack_ts === "string" ? pr.slack_ts : null,
  };
}

/**
 * The queue from the file's text: {updated: Date | null, prs: {key: pr}}, or {error} when the text is not a review
 * queue. Keys that are not "org/repo#N" are left out.
 */
export function parseQueue(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { error: "The review queue file is not valid JSON." }; }
  if (!data || typeof data !== "object" || Array.isArray(data) || (data.prs != null && (typeof data.prs !== "object" || Array.isArray(data.prs))))
    return { error: "The review queue file has no PR list." };
  const prs = {};
  for (const [key, pr] of Object.entries(data.prs ?? {})) if (/^[^#\s]+\/[^#\s]+#\d+$/.test(key) && pr && typeof pr === "object") prs[key] = normal(pr);
  return { updated: utc(data.last_updated), prs };
}

/** The ignore list from reviews.config.json text ("ignore_owners"); [] when there is none. */
export function ignoreOwners(text) {
  try { return list(JSON.parse(text)?.ignore_owners); } catch { return []; }
}

export function compareKeys(a, b) {
  const [ra, na] = a.split("#"), [rb, nb] = b.split("#");
  return ra < rb ? -1 : ra > rb ? 1 : Number(na) - Number(nb);
}

/** The PR that `key` is stacked on: same repo, its head is this PR's base. */
export function stackedOn(prs, key) {
  const repo = key.split("#")[0], base = prs[key].base;
  if (!base) return null;
  return Object.keys(prs).find((k) => k !== key && k.split("#")[0] === repo && prs[k].head === base) ?? null;
}

/** PRs that share a Jira key or form a stack, as sorted key lists, sorted by their first key. */
export function groups(prs) {
  const parent = Object.fromEntries(Object.keys(prs).map((k) => [k, k]));
  const find = (k) => { while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; } return k; };
  const union = (a, b) => { parent[find(a)] = find(b); };
  const byJira = {};
  for (const [k, pr] of Object.entries(prs)) {
    if (pr.jira) union(k, byJira[pr.jira] ??= k);
    const below = stackedOn(prs, k);
    if (below) union(k, below);
  }
  const out = {};
  for (const k of Object.keys(prs)) (out[find(k)] ??= []).push(k);
  return Object.values(out).map((g) => g.sort(compareKeys)).sort((a, b) => compareKeys(a[0], b[0]));
}

/** A group's name: its Jira keys, else "stack"; for one PR, its Jira key or null. */
export function groupLabel(prs, keys) {
  const jiras = [...new Set(keys.map((k) => prs[k].jira).filter(Boolean))].sort();
  return keys.length > 1 ? jiras.join(" + ") || "stack" : prs[keys[0]].jira;
}

export const needsReview = (pr) => pr.review_decision !== "APPROVED" || pr.owners_needed.length > 0;

/**
 * The state key of a row's dot, as pr-state.js names it, so the dot has the color of the board's pill for the same
 * state: "changes" (red) when a reviewer requested changes, "approved" (green) when the PR needs no review, else
 * "pending" (yellow).
 */
export function dotState(pr) {
  if (pr.changes_requested.length || pr.review_decision === "CHANGES_REQUESTED") return "changes";
  return needsReview(pr) ? "pending" : "approved";
}

export const DOT_TIPS = { changes: "Changes requested", approved: "Approved: needs no review", pending: "Needs review" };

/** Owner sets with an ignored owner are left out: that owner alone could approve the set. */
export function shownOwners(pr, ignore) {
  const skip = new Set(ignore.map((o) => o.toLowerCase()));
  return pr.owners_needed.filter((s) => !s.split(" or ").some((o) => skip.has(o.toLowerCase())));
}

/**
 * The sections the summary render shows: "Needs review" (always), then "Approved, waiting to merge" (when it has
 * PRs). Drafts and PRs with no author are left out. Groups go in the order of their oldest post; a group needs review
 * when any of its PRs does. Returns [{title, count, groups: [{label, keys}]}] and the PRs it shows.
 */
export function sections(queue, ignore = []) {
  const prs = {};
  for (const [k, pr] of Object.entries(queue.prs)) if (!pr.draft && pr.author) prs[k] = { ...pr, owners_needed: shownOwners(pr, ignore) };
  const oldest = (g) => g.map((k) => prs[k].posted_at ?? "").sort()[0];
  const all = groups(prs).sort((a, b) => (oldest(a) < oldest(b) ? -1 : oldest(a) > oldest(b) ? 1 : 0));
  const pick = (want) => all.filter((g) => g.some((k) => needsReview(prs[k])) === want).map((keys) => ({ label: groupLabel(prs, keys), keys }));
  const out = [{ title: "Needs review", groups: pick(true) }, { title: "Approved, waiting to merge", groups: pick(false) }]
    .filter((s, i) => i === 0 || s.groups.length)
    .map((s) => ({ ...s, count: s.groups.reduce((n, g) => n + g.keys.length, 0) }));
  return { sections: out, prs };
}

/** "5m", "3h" or "2d" since a UTC time (text or Date); "?" without one. */
export function age(iso, now = Date.now()) {
  const t = iso instanceof Date ? iso : utc(iso);
  if (!t) return "?";
  const s = Math.max(0, (now - t.getTime()) / 1000);
  return s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

/** Whether the queue is over STALE_MS old (or was never updated). */
export function isStale(updated, now = Date.now()) {
  return !updated || now - updated.getTime() > STALE_MS;
}

/** The review state in words, with who approved or asked for changes. */
export function reviewText(pr) {
  const names = [["approved", pr.approvals], ["changes", pr.changes_requested]]
    .filter(([, who]) => who.length).map(([label, who]) => `${label}: ${who.join(", ")}`).join("; ");
  return (DECISIONS[pr.review_decision] ?? "no review rule") + (names ? ` (${names})` : "");
}

export function ciText(ci) {
  return `CI ${ci.state}` + (ci.failing.length ? ` (${ci.failing.join(", ")})` : "");
}

/** What stops a PR: changes requested, red CI, a merge conflict, behind its base, or the PR it is stacked on. */
export function blockers(prs, key) {
  const pr = prs[key], out = [];
  if (pr.changes_requested.length) out.push("changes requested");
  if (pr.ci.state === "red") out.push("CI red");
  if (pr.mergeable === "CONFLICTING") out.push("merge conflict");
  if (pr.merge_state === "BEHIND") out.push("behind base");
  const below = stackedOn(prs, key);
  if (below) out.push(`stacked on ${shortKey(below)}`);
  return out;
}

/** "org/repo#12" as "repo#12". */
export function shortKey(key) {
  const [repo, n] = key.split("#");
  return `${repo.slice(repo.lastIndexOf("/") + 1)}#${n}`;
}
