import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBoard, prOf, sweepTime, ageText, isStale, STALE_MS, statusKind, terminalNamed, focusCommand } from "../harns/mods/orchestrator-board/board.js";
import { barState, barControls, find } from "../harns/mods/harns-mobile/bar.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the board's rows: agent, status, next and PR, also past a note line", () => {
  const { sweep, rows } = parseBoard(read("tests/fixtures/board/board.md"));
  assert.deepEqual(sweep, new Date(2026, 10, 25, 10, 0));
  assert.deepEqual(rows.map((r) => r.agent), ["api-retry", "docs-sweep", "infra-plan", "web-login"]);
  assert.deepEqual(rows[0], {
    agent: "api-retry", status: "working: adds the retry test", next: "review the backoff limits",
    pr: { text: "#42", url: "https://github.com/example/example-api/pull/42" }, project: "adhoc-api-retry", space: "api-retry",
  });
  assert.deepEqual(rows[1].pr, { text: "#7", url: "https://github.com/example/example-docs/pull/7" });
  assert.equal(rows[1].next, "");
  assert.equal(rows[2].pr, null);
  assert.deepEqual(rows[3].pr, { text: "#12", url: null });
});

test("an empty table has no rows, and the header and separator are not rows", () => {
  const board = parseBoard(read("tests/fixtures/board/empty.md"));
  assert.deepEqual(board.rows, []);
  assert.deepEqual(board.sweep, new Date(2026, 10, 25, 11, 50));
});

test("a missing or empty file: no rows and no sweep, and the panel says so", () => {
  assert.deepEqual(parseBoard(""), { sweep: null, rows: [] });
  assert.deepEqual(parseBoard(null), { sweep: null, rows: [] });
  // Text with no table header has no rows, even with table lines.
  assert.deepEqual(parseBoard("| a | b |\n|---|---|\n| 1 | 2 |").rows, []);
  const main = read("harns/mods/orchestrator-board/main.js");
  assert.match(main, /exec\("cat", \["--", path\]\)\.then\([^]*?if \(r\.code !== 0\) throw[^]*?\}\)\.catch\(\(\) => \{[^]*?this\.missing = true;/, "a failed read shows the missing state");
  assert.match(main, /"No board yet"/);
  assert.match(main, /"Nothing on the board"/);
  assert.doesNotMatch(main, /writeFile|unlink|mkdir|watchFolder|readdir|fs\/promises/, "the panel reads board.md only and never writes");
  assert.equal((main.match(/exec\(/g) ?? []).length, 1, "one program run: cat of the board");
});

test("the sweep's age, and stale after 30 minutes", () => {
  const sweep = sweepTime("_Last sweep: 2026-11-25 11:50_");
  const at = (min) => sweep.getTime() + min * 60000;
  assert.equal(ageText(sweep, at(0)), "just now");
  assert.equal(ageText(sweep, at(12)), "12 min ago");
  assert.equal(ageText(sweep, at(185)), "3 h ago");
  assert.equal(ageText(sweep, at(3 * 1440)), "3 d ago");
  assert.equal(ageText(null), "never");
  assert.equal(STALE_MS, 30 * 60000);
  assert.equal(isStale(sweep, at(30)), false);
  assert.equal(isStale(sweep, at(31)), true);
  assert.equal(isStale(null), true);
});

test("PR cells and status words", () => {
  assert.equal(prOf("-"), null);
  assert.deepEqual(prOf("[PR 5](https://x.test/pull/5)"), { text: "PR 5", url: "https://x.test/pull/5" });
  assert.deepEqual(prOf("https://x.test/a/b"), { text: "x.test/a/b", url: "https://x.test/a/b" });
  assert.deepEqual(["working: x", "done: y", "on hold: z", "idle; q", "blocked: w"].map(statusKind), ["working", "done", "hold", "idle", "blocked"]);
});

test("a row click focuses the agent's terminal by its name", () => {
  const terms = [{ address: "mac2/t1", name: "api-retry", state: "live" }, { address: "t5", name: "api-retry", state: "live" }, { address: "t6", name: "old", state: "finished" }];
  assert.equal(terminalNamed(terms, "api-retry").address, "t5", "this computer's first");
  assert.equal(terminalNamed(terms, "old"), null);
  assert.equal(terminalNamed(terms, "nobody"), null);
  const panes = [{ pane: "p1", terminal: "t5" }, { pane: "pc", terminal: null, mod: "agent-chat" }];
  assert.deepEqual(focusCommand({ address: "t5" }, panes, {}), ["pane.focus", { pane: "p1" }]);
  assert.deepEqual(focusCommand({ address: "t9" }, panes, { pc: { terminal: "t9" } }), ["pane.focus", { pane: "pc" }], "an agent shown as a chat pane");
  assert.deepEqual(focusCommand({ address: "t8" }, panes, {}), ["terminal.peek", { terminal: "t8" }]);
  assert.equal(focusCommand(null, panes, {}), null);
});

test("a key shows and hides the panel; hidden, the desktop layouts look as before", () => {
  const keys = JSON.parse(read("config/keys.json"));
  assert.equal(keys.global["ctrl-alt-cmd-g"], "layout.toggle:board");
  assert.deepEqual(keys["layout:harns-mobile"]["ctrl-alt-cmd-g"], { command: "layout.select", args: { stack: "mobile-body", child: "board" } });
  assert.equal(JSON.parse(read("harns/layouts/harns.keys.json"))["ctrl-alt-cmd-g"], "layout.toggle:board");
  for (const path of ["harns/layouts/harns.json", "config/layouts/main-wide.json", "config/layouts/main-stacked.json"]) {
    const root = JSON.parse(read(path));
    const body = find(root, "work-body"), board = find(root, "board");
    assert.equal(board.hidden, true, `${path}: hidden until the key`);
    assert.equal(board.content.mod, "orchestrator-board");
    assert.equal(body.children.at(-1), board, `${path}: the last thing in the work row, after the Files panel`);
  }
});

test("the phone bar opens the board as a full-width sheet and closes it", () => {
  const controls = barControls({ drawer: false, board: false, view: "terminal", canChat: true });
  const open = controls.find((c) => c.id === "board");
  assert.deepEqual(open.command, ["layout.select", { stack: "mobile-body", child: "board" }]);
  assert.ok(open.w >= 44 && open.h >= 44);
  const shut = barControls({ drawer: false, board: true, view: "terminal", canChat: true });
  assert.equal(shut.length, 1);
  assert.deepEqual(shut[0].command, ["layout.select", { stack: "mobile-body", child: "chat-view" }]);
  const mobile = structuredClone(JSON.parse(read("harns/layouts/harns-mobile.json")));
  find(mobile, "mobile-body").active = "board";
  assert.equal(barState(mobile).board, true);
});
