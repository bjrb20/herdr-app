import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  reviewsPath, parseQueue, ignoreOwners, sections, groups, groupLabel, stackedOn, age, isStale, STALE_MS, reviewText,
  ciText, blockers, shortKey, utc, dotState, DOT_TIPS, slackBase, slackUrl, titleLink,
} from "../harns/mods/review-queue/queue.js";
import { greenOf, GREEN, stateColour } from "../harns/mods/review-queue/pr-state.js";
import * as boardState from "../harns/mods/orchestrator-board/pr-state.js";
import { find } from "../harns/mods/harns-mobile/bar.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const fixture = () => parseQueue(read("tests/fixtures/reviews/reviews.json"));
const NOW = Date.UTC(2026, 10, 25, 10, 12);

test("parsing: the update time, every PR, and the fields the panel reads", () => {
  const q = fixture();
  assert.deepEqual(q.updated, new Date(Date.UTC(2026, 10, 25, 10, 0)));
  assert.equal(Object.keys(q.prs).length, 8);
  const pr = q.prs["example/example-api#12"];
  assert.equal(pr.title, "[ABC-3] Retry the payment call");
  assert.equal(pr.url, "https://github.com/example/example-api/pull/12");
  assert.deepEqual([pr.author, pr.jira, pr.review_decision, pr.mergeable], ["alice", "ABC-3", "CHANGES_REQUESTED", "CONFLICTING"]);
  assert.deepEqual(pr.changes_requested, ["bob"]);
  // Missing fields get the tool's defaults; keys that are not org/repo#N are left out.
  const thin = parseQueue('{"prs": {"example/example-api#5": {"title": "t", "author": "bob"}, "not a key": {}}}');
  assert.deepEqual(Object.keys(thin.prs), ["example/example-api#5"]);
  assert.deepEqual(thin.prs["example/example-api#5"].ci, { state: "none", failing: [] });
  assert.deepEqual(thin.prs["example/example-api#5"].owners_needed, []);
  assert.equal(thin.updated, null);
  assert.equal(utc("2026-11-25 10:00"), null, "only the tool's UTC form");
});

test("the groups and their order match the tool's summary render", () => {
  const { sections: s, prs } = sections(fixture());
  assert.deepEqual(s.map((x) => [x.title, x.count]), [["Needs review", 4], ["Approved, waiting to merge", 2]]);
  assert.deepEqual(s[0].groups, [
    { label: "ABC-3", keys: ["example/example-api#12"] },
    { label: "stack", keys: ["example/example-api#40", "example/example-api#41"] },
    { label: null, keys: ["example/example-web#9"] },
  ]);
  assert.deepEqual(s[1].groups, [{ label: "ABC-2", keys: ["example/example-docs#3", "example/example-web#7"] }]);
  assert.equal(prs["example/example-api#50"], undefined, "drafts are left out");
  assert.equal(prs["example/example-api#51"], undefined, "a PR with no author is left out");
});

test("a stack stays together, in the section of its PR that needs review", () => {
  const q = fixture();
  assert.equal(stackedOn(q.prs, "example/example-api#41"), "example/example-api#40");
  assert.equal(stackedOn(q.prs, "example/example-api#40"), null);
  // #40 is approved on its own, but #41 on top of it needs review: the whole stack shows under "Needs review".
  const { sections: s } = sections(q);
  assert.ok(s[0].groups.some((g) => g.keys.includes("example/example-api#40")));
  assert.ok(!s[1].groups.some((g) => g.keys.includes("example/example-api#40")));
  assert.deepEqual(blockers(q.prs, "example/example-api#41"), ["CI red", "stacked on example-api#40"]);
});

test("groups by Jira key, and the labels", () => {
  const q = fixture();
  const all = groups(q.prs);
  assert.ok(all.some((g) => g.join() === "example/example-docs#3,example/example-web#7"));
  assert.equal(groupLabel(q.prs, ["example/example-docs#3", "example/example-web#7"]), "ABC-2");
  assert.equal(groupLabel(q.prs, ["example/example-api#40", "example/example-api#41"]), "stack");
  assert.equal(groupLabel(q.prs, ["example/example-web#9"]), null);
});

test("owners still needed keep a PR in review, unless reviews.config.json ignores them", () => {
  assert.deepEqual(ignoreOwners('{"ignore_owners": ["@example/platform"]}'), ["@example/platform"]);
  assert.deepEqual(ignoreOwners(""), []);
  assert.deepEqual(ignoreOwners("{oops"), []);
  const { sections: s, prs } = sections(fixture(), ["@example/platform", "@example/web"]);
  assert.deepEqual(s[0].groups.map((g) => g.keys[0]), ["example/example-api#12", "example/example-api#40"]);
  assert.ok(s[1].groups.some((g) => g.keys.includes("example/example-web#9")));
  assert.deepEqual(prs["example/example-web#9"].owners_needed, []);
});

test("an empty queue shows Needs review only", () => {
  const { sections: s } = sections(parseQueue('{"last_updated": null, "prs": {}, "removed": []}'));
  assert.deepEqual(s, [{ title: "Needs review", groups: [], count: 0 }]);
});

test("the row text: repo#number, age, review state, CI and blockers", () => {
  const q = fixture();
  assert.equal(shortKey("example/example-api#12"), "example-api#12");
  assert.equal(age("2026-11-25T10:00:00Z", NOW), "12m");
  assert.equal(age("2026-11-25T07:00:00Z", NOW), "3h");
  assert.equal(age("2026-11-23T08:00:00Z", NOW), "2d");
  assert.equal(age(null, NOW), "?");
  assert.equal(reviewText(q.prs["example/example-api#12"]), "changes requested (changes: bob)");
  assert.equal(reviewText(q.prs["example/example-api#40"]), "approved (approved: alice)");
  assert.equal(reviewText({ ...q.prs["example/example-api#40"], review_decision: null, approvals: [] }), "no review rule");
  assert.equal(ciText(q.prs["example/example-api#41"].ci), "CI red (unit-tests)");
  assert.deepEqual(blockers(q.prs, "example/example-api#12"), ["changes requested", "merge conflict"]);
  assert.deepEqual(blockers(q.prs, "example/example-web#7"), ["behind base"]);
});

test("the stale mark after 30 minutes", () => {
  const updated = fixture().updated;
  assert.equal(STALE_MS, 30 * 60000);
  assert.equal(isStale(updated, updated.getTime() + 30 * 60000), false);
  assert.equal(isStale(updated, updated.getTime() + 31 * 60000), true);
  assert.equal(isStale(null), true);
});

test("a malformed file shows a message, not an error", () => {
  assert.deepEqual(parseQueue(read("tests/fixtures/reviews/malformed.json")), { error: "The review queue file is not valid JSON." });
  assert.deepEqual(parseQueue(read("tests/fixtures/reviews/no-prs.json")), { error: "The review queue file has no PR list." });
  assert.deepEqual(parseQueue('{"prs": []}'), { error: "The review queue file has no PR list." });
  assert.ok(parseQueue("").error);
});

test("a missing file shows the empty state; the panel never writes and never takes the lock", () => {
  const main = read("harns/mods/review-queue/main.js");
  assert.match(main, /return Promise\.all\(\[cat\(path\), [^]*?\}\)\.catch\(\(\) => \{[^]*?this\.missing = true;/, "a failed read of reviews.json shows the missing state");
  assert.match(main, /"No review queue yet"/);
  assert.doesNotMatch(main, /writeFile|unlink|mkdir|rename|fs\/promises|flock|reviews\.lock/, "read-only");
  assert.equal((main.match(/exec\(/g) ?? []).length, 1, "one program: cat");
});

test("the file: reviews-path, else reviews.json beside the board", () => {
  const home = "/home/a";
  assert.equal(reviewsPath("", "", home), "/home/a/repos/orchestrator-vault/reviews.json");
  assert.equal(reviewsPath(null, "~/repos/vault/board.md\n", home), "/home/a/repos/vault/reviews.json");
  assert.equal(reviewsPath("", "/srv/board.md", home), "/srv/reviews.json");
  assert.equal(reviewsPath("~/queue/reviews.json\n", "/srv/board.md", home), "/home/a/queue/reviews.json");
  assert.doesNotMatch(read("install.sh"), /reviews-path/, "install.sh never writes the path file");
});

test("the panel sits below the board, in the same toggled side area", () => {
  for (const path of ["harns/layouts/harns.json", "config/layouts/main-wide.json", "config/layouts/main-stacked.json"]) {
    const root = JSON.parse(read(path)), board = find(root, "board");
    assert.equal(board.type, "column", path);
    assert.equal(board.hidden, true, `${path}: hidden until Cmd+G`);
    const stacked = find(root, "board-stacked");
    assert.equal(stacked.type, "column", path);
    assert.deepEqual(stacked.children.map((c) => c.content.mod), ["orchestrator-board", "review-queue"], path);
  }
});

test("every row has a dot: red for changes requested, green for approved, yellow for review needed", () => {
  const { sections: s, prs } = sections(fixture());
  const dots = (sec) => sec.groups.flatMap((g) => g.keys.map((k) => [k, dotState(prs[k])]));
  // Every row in "Approved, waiting to merge" is green.
  assert.deepEqual(dots(s[1]), [["example/example-docs#3", "approved"], ["example/example-web#7", "approved"]]);
  // In "Needs review": changes requested, the approved PR at the foot of the stack, then two that need review
  // (owners still needed is not approved).
  assert.deepEqual(dots(s[0]), [
    ["example/example-api#12", "changes"], ["example/example-api#40", "approved"], ["example/example-api#41", "pending"], ["example/example-web#9", "pending"],
  ]);
  const pr = (over) => ({ review_decision: "REVIEW_REQUIRED", changes_requested: [], owners_needed: [], ...over });
  assert.equal(dotState(pr({ changes_requested: ["a-reviewer"] })), "changes");
  assert.equal(dotState(pr({ review_decision: "CHANGES_REQUESTED" })), "changes");
  assert.equal(dotState(pr({ review_decision: "APPROVED" })), "approved");
  assert.equal(dotState(pr({ review_decision: "APPROVED", owners_needed: ["example/api-owners"] })), "pending");
  assert.equal(dotState(pr({ review_decision: null })), "pending");
  assert.deepEqual(DOT_TIPS, { changes: "Changes requested", approved: "Approved: needs no review", pending: "Needs review" });
  const main = read("harns/mods/review-queue/main.js");
  assert.match(main, /\.child\(div\(\)\.id\(`review-dot-\$\{key\}`\)\.size\(7\)\.flex_none\(\)\.rounded\(4\)\.bg\(stateColour\(state, t\)\)\.tooltip\(DOT_TIPS\[state\]\)\)/, "one dot on every row");
  assert.match(read("harns/mods/orchestrator-board/main.js"), /div\(\)\.size\(7\)/, "the board's dots are 7 px too");
});

test("the 3 dot colours are the board's pill colours for the same states", () => {
  const matteBlack = { ansi1: "#d35f5f", ansi2: "#ffc107", working: "#e68e0d" };
  assert.equal(stateColour("changes", matteBlack), "#d35f5f");
  assert.equal(stateColour("approved", matteBlack), "#3fb950");
  assert.equal(stateColour("pending", matteBlack), "#e3c341");
  const other = { ansi1: "#e06c75", ansi2: "#98c379", working: "#61afef" };
  for (const t of [matteBlack, other, {}]) {
    for (const k of ["changes", "approved", "pending"]) assert.equal(stateColour(k, t), boardState.stateColour(k, t), k);
  }
  assert.equal(stateColour("changes", other), "#e06c75");
  assert.equal(stateColour("approved", other), "#98c379");
});

test("the dot's green: the theme's ANSI green when it is green, else a fixed green", () => {
  assert.equal(greenOf("#98c379"), "#98c379");
  assert.equal(greenOf("#549e6a"), "#549e6a");
  assert.equal(greenOf("#72b6a0"), "#72b6a0");
  assert.equal(greenOf("#ffc107"), GREEN, "an amber ANSI 2");
  assert.equal(greenOf("#bebebe"), GREEN, "a grey");
  assert.equal(greenOf(undefined), GREEN);
});

// An invented chat workspace: the panel only adds /p<ts> to the channel's archive link.
const ARCHIVE = "https://chat.example.com/archives/C0EXAMPLE";

test("the Slack channel link comes from the reviews-slack setting file", () => {
  assert.equal(slackBase(`${ARCHIVE}\n`), ARCHIVE);
  assert.equal(slackBase(`  ${ARCHIVE}/  \nsecond line`), ARCHIVE, "the first line, trimmed, with no / at the end");
  for (const bad of ["", null, undefined, "http://chat.example.com/archives/C0EXAMPLE", "https://chat.example.com/C0EXAMPLE", "not a link"]) {
    assert.equal(slackBase(bad), "", String(bad));
  }
});

test("a click on the title opens the PR's Slack review post; with no post, the PR on GitHub", () => {
  const { prs } = parseQueue(read("tests/fixtures/reviews/reviews.json"));
  const api12 = prs["example/example-api#12"];
  assert.equal(api12.slack_ts, "1764064000.000100");
  assert.equal(slackUrl(api12, ARCHIVE), `${ARCHIVE}/p1764064000000100`, "the ts with no dot, as the review-queue tool links it");
  assert.deepEqual(titleLink(api12, ARCHIVE), { url: `${ARCHIVE}/p1764064000000100`, tip: "Open the review post in Slack" });
  // Fallbacks: a PR with no Slack post, no setting file, or a bad ts.
  const web9 = prs["example/example-web#9"];
  assert.equal(web9.slack_ts, null);
  assert.deepEqual(titleLink(web9, ARCHIVE), { url: web9.url, tip: `${web9.url}\nNo Slack post: opens the PR` });
  assert.equal(titleLink(api12, "").url, api12.url);
  assert.equal(titleLink({ ...api12, slack_ts: "12345" }, ARCHIVE).url, api12.url);
  assert.equal(titleLink({ ...web9, url: null }, ARCHIVE), null, "no link at all: the title is plain text");
});

test("the second line opens the PR on GitHub, and its repo#number looks like a link", () => {
  const main = read("harns/mods/review-queue/main.js");
  assert.match(main, /link\(div\(\)\.id\(`review-title-\$\{key\}`\)[^\n]*\.child\(pr\.title\), titleLink\(pr, this\.slack\)\)/, "the title: Slack, else GitHub");
  assert.match(main, /const github = pr\.url \? \{ url: pr\.url, tip: pr\.url \} : null;/);
  assert.match(main, /link\(h_flex\(\)\.id\(`review-pr-\$\{key\}`\)[\s\S]*?\.child\(div\(\)\.flex_none\(\)\.when\(Boolean\(github\), \(el\) => el\.text_color\(t\.accent\)\.underline\(\)\)\.child\(shortKey\(key\)\)\)[\s\S]*?, github\)\)/, "repo#number in the link color, underlined");
  assert.match(main, /optional\(`\$\{appHome\(\)\}\/reviews-slack`\)/, "the setting file is in the app's home, not in the repo");
  assert.doesNotMatch(main + read("harns/mods/review-queue/queue.js"), /slack\.com/, "the repo holds no workspace link");
});
