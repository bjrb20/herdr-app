import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBoard, prsOf, boardShown } from "../harns/mods/orchestrator-board/board.js";
import {
  prState, stateFacts, worstState, stackOrder, stateColour, ciRollup, greenOf, GREEN, STATES, GH_FIELDS,
} from "../harns/mods/orchestrator-board/pr-state.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const url = (n) => `https://github.com/example/example-api/pull/${n}`;
// gh pr view output, invented.
const view = (over = {}) => ({
  state: "OPEN", isDraft: false, reviewDecision: "REVIEW_REQUIRED", mergeable: "MERGEABLE", title: "Add the export",
  baseRefName: "main", headRefName: "export-1", statusCheckRollup: [{ __typename: "CheckRun", name: "unit", workflowName: "ci", status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-11-25T10:00:00Z" }],
  ...over,
});
const run = (conclusion, startedAt, status = "COMPLETED") => ({ __typename: "CheckRun", name: "unit", workflowName: "ci", status, conclusion, startedAt });

test("a cell with several PR URLs is a stack, in the cell's order; other cells keep one pill", () => {
  const row = parseBoard(read("tests/fixtures/board/board.md")).rows.find((r) => r.agent === "data-export");
  assert.deepEqual(row.prs, [{ text: "#61", url: url(61) }, { text: "#63", url: url(63) }, { text: "#62", url: url(62) }]);
  assert.deepEqual(row.pr, row.prs[0]);
  assert.deepEqual(prsOf(`${url(5)}, ${url(6)}`).map((p) => p.text), ["#5", "#6"]);
  assert.deepEqual(prsOf(`${url(5)} ${url(5)}`), [{ text: "#5", url: url(5) }], "a repeated URL is one PR");
  assert.deepEqual(prsOf("[#42](https://github.com/example/example-api/pull/42)"), [{ text: "#42", url: url(42) }]);
  assert.deepEqual(prsOf("#12"), [{ text: "#12", url: null }]);
  assert.deepEqual(prsOf("-"), []);
});

test("the stack order: bottom to top by base and head branches, else the board's order", () => {
  const items = [
    { text: "#61", base: "main", head: "export-models" },
    { text: "#63", base: "export-api", head: "export-ui" },
    { text: "#62", base: "export-models", head: "export-api" },
  ];
  assert.deepEqual(stackOrder(items).map((p) => p.text), ["#61", "#62", "#63"]);
  const noView = items.map((p, i) => (i === 1 ? { ...p, base: undefined, head: undefined } : p));
  assert.deepEqual(stackOrder(noView).map((p) => p.text), ["#61", "#63", "#62"], "gh failed for one: the board's order");
  const broken = [items[0], { ...items[1], base: "elsewhere" }, items[2]];
  assert.deepEqual(stackOrder(broken).map((p) => p.text), ["#61", "#63", "#62"], "two chains: the board's order");
});

test("each state from gh pr view", () => {
  assert.equal(prState(view()), "pending");
  assert.equal(prState(view({ reviewDecision: "APPROVED" })), "approved");
  assert.equal(prState(view({ reviewDecision: "CHANGES_REQUESTED" })), "changes");
  assert.equal(prState(view({ isDraft: true })), "draft");
  assert.equal(prState(view({ mergeable: "CONFLICTING" })), "conflict");
  assert.equal(prState(view({ mergeable: "UNKNOWN" })), "pending", "UNKNOWN is not a conflict");
  assert.equal(prState(view({ state: "MERGED" })), "merged");
  assert.equal(prState(view({ state: "CLOSED" })), "closed");
  assert.equal(prState(view({ statusCheckRollup: [run(null, "2026-11-25T10:00:00Z", "IN_PROGRESS")] })), "running");
  assert.equal(prState(view({ statusCheckRollup: [run("FAILURE", "2026-11-25T10:00:00Z")] })), "failed");
  assert.equal(prState(view({ reviewDecision: "", statusCheckRollup: null })), "pending", "no review rule and no CI");
  assert.equal(stateFacts(view({ reviewDecision: "APPROVED", statusCheckRollup: [run(null, "x", "QUEUED")] })), "approved · CI running");
});

test("CI counts only the latest run of each check: a rerun clears an old failure", () => {
  assert.equal(ciRollup([run("FAILURE", "2026-11-25T09:00:00Z"), run("SUCCESS", "2026-11-25T10:00:00Z")]), "green");
  assert.equal(ciRollup([run("SUCCESS", "2026-11-25T09:00:00Z"), run("FAILURE", "2026-11-25T10:00:00Z")]), "red");
  assert.equal(ciRollup([{ __typename: "StatusContext", context: "deploy", state: "PENDING" }]), "running");
  assert.equal(ciRollup(null), "none");
});

test("the colour of each state", () => {
  const matteBlack = { ansi1: "#d35f5f", ansi2: "#ffc107", working: "#e68e0d" };
  const colours = Object.fromEntries(STATES.map((s) => [s.key, stateColour(s.key, matteBlack)]));
  assert.deepEqual(colours, {
    conflict: "#d35f5f", failed: "#d35f5f", changes: "#d35f5f", unknown: null, running: "#e68e0d", pending: "#e3c341",
    draft: null, approved: GREEN, closed: null, merged: "#a371f7",
  });
  assert.equal(GREEN, "#3fb950", "the same green as the review queue dot");
  // A theme with a real green and red uses them; one whose "working" is not amber gets the fixed amber.
  const other = { ansi1: "#e06c75", ansi2: "#98c379", working: "#61afef" };
  assert.equal(stateColour("approved", other), "#98c379");
  assert.equal(stateColour("failed", other), "#e06c75");
  assert.equal(stateColour("running", other), "#db8b0b");
  assert.equal(greenOf("#ffc107"), GREEN);
});

test("a stack shows its worst state; an unknown PR keeps it from showing green", () => {
  assert.equal(worstState(["approved", "pending", "merged"]), "pending");
  assert.equal(worstState(["approved", "failed", "running"]), "failed");
  assert.equal(worstState(["merged", "merged"]), "merged");
  assert.equal(worstState(["approved", "unknown"]), "unknown");
  assert.equal(worstState(["conflict", "changes", "failed"]), "conflict");
  assert.equal(worstState([]), "unknown");
});

test("a gh failure gives a grey pill and no error", () => {
  for (const failed of [null, undefined, "not json", 42]) {
    assert.equal(prState(failed), "unknown");
    assert.equal(stateColour(prState(failed), {}), null);
  }
  const main = read("harns/mods/orchestrator-board/main.js");
  assert.match(main, /\.then\(\(r\) => \(r\.code === 0 \? JSON\.parse\(r\.stdout\) : null\)\)\.catch\(\(\) => null\)/, "a non-zero exit, a rejection or bad JSON is null");
  assert.match(main, /view: view && typeof view === "object" \? view : null/);
  assert.equal(GH_FIELDS, "state,isDraft,reviewDecision,mergeable,statusCheckRollup,title,baseRefName,headRefName");
});

test("gh runs in the background, at most every 2 minutes, and only while the board shows", () => {
  const main = read("harns/mods/orchestrator-board/main.js");
  assert.match(main, /PR_MS = 2 \* 60 \* 1000/);
  assert.match(main, /if \(checking\(\) \|\| appWindow\(\)\?\.visible === false\) return;/);
  assert.match(main, /if \(!boardShown\(root\) \|\| \(mine && arrangement\(root\) && arrangement\(root\) !== mine\)\) return;/, "the hidden arrangement's copy asks nothing");
  assert.match(main, /if \(!seen \|\| now - seen\.at > PR_MS\) ask\(/);
  assert.match(main, /GH_AT_ONCE = 3/);
  assert.doesNotMatch(main, /await exec|execSync/, "no call waits on gh");
  const desk = { id: "root", children: [{ id: "board", type: "column", hidden: true, children: [] }] };
  assert.equal(boardShown(desk), false);
  desk.children[0].hidden = false;
  assert.equal(boardShown(desk), true);
  const phone = { id: "root", children: [{ id: "mobile-body", type: "stack", active: "chat-view", children: [{ id: "board" }] }] };
  assert.equal(boardShown(phone), false);
  phone.children[0].active = "board";
  assert.equal(boardShown(phone), true);
});

test("nested stack pills and the stack pill stop the row click", () => {
  const main = read("harns/mods/orchestrator-board/main.js");
  assert.match(main, /\.on_click\(\(_e, cx\) => \{ cx\.stop_propagation\(\); openUrl\(url\); \}\)/);
  assert.match(main, /`board-pr-\$\{i\}-\$\{j\}`/, "each nested pill has its own id");
  assert.match(main, /v_flex\(\)\.pl\(15\)\.pt\(2\)\.gap\(5\)\.children\(stack\.map/, "a 5 px gap between the nested lines, so the pills do not touch");
  assert.match(main, /text: `stack \(\$\{stack\.length\}\)`, url: stack\[0\]\.url/, "the stack pill opens the bottom PR");
});
