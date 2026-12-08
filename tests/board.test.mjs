import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseBoard, prOf, sweepTime, ageText, isStale, STALE_MS, statusKind, terminalNamed, focusCommand, boardPath, DEFAULT_BOARD } from "../harns/mods/orchestrator-board/board.js";
import { barState, barControls, find } from "../harns/mods/harns-mobile/bar.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("the board's rows: agent, status, next and PR, also past a note line", () => {
  const { sweep, rows } = parseBoard(read("tests/fixtures/board/board.md"));
  assert.deepEqual(sweep, new Date(2026, 10, 25, 10, 0));
  assert.deepEqual(rows.map((r) => r.agent), ["api-retry", "docs-sweep", "infra-plan", "web-login", "data-export"]);
  assert.deepEqual(rows[0], {
    agent: "api-retry", status: "working: adds the retry test", next: "review the backoff limits",
    pr: { text: "#42", url: "https://github.com/example/example-api/pull/42" },
    prs: [{ text: "#42", url: "https://github.com/example/example-api/pull/42" }], project: "adhoc-api-retry", space: "api-retry",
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
  assert.match(main, /exec\("cat", \["--", path\]\)\.then\(\(r\) => \{\s*if \(r\.code !== 0\) throw/, "a failed read throws");
  assert.match(main, /return cat\(path\)\.then\([^]*?\}\)\.catch\(\(\) => \{[^]*?this\.missing = true;/, "a failed board read shows the missing state");
  assert.match(main, /"No board yet"/);
  assert.match(main, /"Nothing on the board"/);
  assert.doesNotMatch(main, /writeFile|unlink|mkdir|watchFolder|readdir|fs\/promises/, "the panel reads board.md only and never writes");
  assert.deepEqual(main.match(/exec\("[a-z]+"/g), ['exec("gh"', 'exec("cat"'], "two programs: gh pr view, and cat of the path file and the board");
  assert.match(main, /exec\("gh", \["pr", "view", url, "--json", GH_FIELDS\]/, "gh only reads");
  assert.match(main, /cat\(`\$\{appHome\(\)\}\/board-path`\)\.catch\(\(\) => ""\)/, "no path file: the default board");
});

test("the board file: the orchestrator vault's board, else the first line of the board-path file", () => {
  assert.equal(DEFAULT_BOARD, "~/repos/orchestrator-vault/board.md");
  assert.equal(boardPath("", "/home/a"), "/home/a/repos/orchestrator-vault/board.md");
  assert.equal(boardPath(null, "/home/a"), "/home/a/repos/orchestrator-vault/board.md");
  assert.equal(boardPath("  \n", "/home/a"), "/home/a/repos/orchestrator-vault/board.md");
  assert.equal(boardPath("~/repos/vault/board.md\n", "/home/a"), "/home/a/repos/vault/board.md");
  assert.equal(boardPath("/srv/board.md\r\nmore", "/home/a"), "/srv/board.md");
  assert.equal(boardPath("~other/board.md", "/home/a"), "~other/board.md");
  const install = read("install.sh");
  assert.doesNotMatch(install, /board-path/, "install.sh never writes the path file");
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
  const panes = [{ pane: "p1", terminal: "t5" }, { pane: "pc", terminal: null, mod: "markdown-files" }];
  assert.deepEqual(focusCommand({ address: "t5" }, panes), ["pane.focus", { pane: "p1" }]);
  assert.deepEqual(focusCommand({ address: "t8" }, panes), ["terminal.peek", { terminal: "t8" }]);
  assert.equal(focusCommand(null, panes), null);
});

test("a key shows and hides the panel; hidden, the desktop layouts look as before", () => {
  const keys = JSON.parse(read("config/keys.json"));
  assert.equal(keys.global["ctrl-alt-cmd-g"], "layout.toggle:board");
  assert.deepEqual(keys["layout:harns-mobile"]["ctrl-alt-cmd-g"], { command: "layout.select", args: { stack: "mobile-body", child: "board" } });
  assert.equal(JSON.parse(read("harns/layouts/harns.keys.json"))["ctrl-alt-cmd-g"], "layout.toggle:board");
  assert.deepEqual(keys["layout:harns"], JSON.parse(read("harns/layouts/harns.keys.json")), "keys.json has the harns layout keys");
  for (const path of ["harns/layouts/harns.json", "config/layouts/main-wide.json", "config/layouts/main-stacked.json"]) {
    const root = JSON.parse(read(path));
    const body = find(root, "work-body"), board = find(root, "board");
    assert.equal(board.hidden, true, `${path}: hidden until the key`);
    const stacked = find(root, "board-stacked");
    assert.equal(stacked.children[0].content.mod, "orchestrator-board", `${path}: the board at the top of the side area`);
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
