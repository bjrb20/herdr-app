import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arrangement, arrangeCommands, ARRANGEMENTS, boardShown } from "../harns/mods/orchestrator-board/board.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const find = (n, id) => (n?.id === id ? n : (n?.children ?? []).map((c) => find(c, id)).find(Boolean) ?? null);
const LAYOUTS = ["harns/layouts/harns.json", "config/layouts/main-wide.json", "config/layouts/main-stacked.json"];

test("each desktop layout has both arrangements in a stack inside the board column", () => {
  for (const path of LAYOUTS) {
    const root = JSON.parse(read(path)), board = find(root, "board"), stack = find(root, "board-arrange");
    assert.deepEqual(board.children, [stack], `${path}: the stack fills the board column`);
    assert.equal(stack.type, "stack", path);
    assert.equal(stack.active, "board-stacked", `${path}: stacked at first, as before`);
    assert.deepEqual(board.size, { px: 340 }, path);
    assert.ok(board.max >= 720, `${path}: the column can be 720 px wide`);
    const [stacked, side] = stack.children;
    assert.deepEqual([stacked.id, stacked.type, side.id, side.type], ["board-stacked", "column", "board-side", "row"], path);
    // The stacked blocks keep their ids, so a saved drag of the divider between them still applies.
    assert.deepEqual(stacked.children.map((c) => [c.id, c.content.mod, c.content.props]), [
      ["board-list", "orchestrator-board", { arrange: "stacked" }], ["review-queue", "review-queue", { arrange: "stacked" }]], path);
    assert.deepEqual(side.children.map((c) => [c.id, c.content.mod, c.content.props, c.size]), [
      ["board-list-side", "orchestrator-board", { arrange: "side" }, { weight: 1 }],
      ["review-queue-side", "review-queue", { arrange: "side" }, { weight: 1 }]], `${path}: each half of the width`);
  }
  assert.equal(find(JSON.parse(read("harns/layouts/harns-mobile.json")), "board-arrange"), null, "the phone layout keeps one sheet");
});

test("the arrangement that shows, from the stack's active child", () => {
  const root = JSON.parse(read("harns/layouts/harns.json"));
  assert.equal(arrangement(root), "stacked");
  find(root, "board-arrange").active = "board-side";
  assert.equal(arrangement(root), "side");
  delete find(root, "board-arrange").active;
  assert.equal(arrangement(root), "stacked", "no active child: the first child shows");
  assert.equal(arrangement(JSON.parse(read("harns/layouts/harns-mobile.json"))), null);
});

test("a click switches to the other arrangement and gives the column its width: 340 px stacked, 720 px side by side", () => {
  assert.deepEqual(arrangeCommands("stacked"), [
    ["layout.select", { stack: "board-arrange", child: "board-side" }], ["layout.resize", { id: "board", px: 720 }]]);
  assert.deepEqual(arrangeCommands("side"), [
    ["layout.select", { stack: "board-arrange", child: "board-stacked" }], ["layout.resize", { id: "board", px: 340 }]]);
  assert.deepEqual([ARRANGEMENTS.stacked.label, ARRANGEMENTS.side.label], ["Side by side", "Stacked"], "the label names what a click gives");
});

test("Cmd+G still shows and hides the whole column, in both arrangements; no new key", () => {
  const keys = JSON.parse(read("config/keys.json"));
  assert.equal(keys.global["ctrl-alt-cmd-g"], "layout.toggle:board");
  assert.doesNotMatch(read("config/keys.json") + read("harns/layouts/harns.keys.json"), /board-arrange|board-side/);
  const root = JSON.parse(read("harns/layouts/harns.json"));
  find(root, "board-arrange").active = "board-side";
  assert.equal(boardShown(root), false, "hidden column");
  find(root, "board").hidden = false;
  assert.equal(boardShown(root), true);
});

test("the button sits at the top of the board panel only, not on the phone sheet", () => {
  const main = read("harns/mods/orchestrator-board/main.js");
  assert.match(main, /\.when\(Boolean\(ARRANGEMENTS\[props\(\)\?\.arrange\]\) && !sheet, \(el\) => el\.child\(this\.arrangeButton\(t, props\(\)\.arrange\)\)\)/);
  assert.match(main, /for \(const c of arrangeCommands\(from\)\) run\(\.\.\.c\);/);
  assert.doesNotMatch(read("harns/mods/review-queue/main.js"), /arrangeButton|arrangeCommands|layout\.select/, "no button in the queue");
});

test("the board and review queue headers line up: the same height, padding, border and title", () => {
  const head = (path) => {
    const main = read(path);
    const height = /\bHEAD = (\d+)/.exec(main)?.[1];
    const line = /const head = h_flex\(\)\.flex_none\(\)\.h\(([^)]*)\)(\.px\(\d+\)\.gap\(\d+\)\.items_center\(\)\.border_b\(1\)\.border_color\(t\.border\))\n\s*.*?(\.child\(div\(\)\.flex_1\(\)\.font_semibold\(\)\.text_size\([\d.]+\))/s.exec(main);
    assert.ok(height && line, path);
    return { height, use: line[1].replace("sheet ? TAP : ", ""), rest: line[2], title: line[3] };
  };
  const board = head("harns/mods/orchestrator-board/main.js"), queue = head("harns/mods/review-queue/main.js");
  assert.deepEqual(board, queue);
  assert.deepEqual([board.height, board.use], ["40", "HEAD"]);
  // The queue's top border parts it from the board above it; side by side it would push the queue 1 px down.
  assert.match(read("harns/mods/review-queue/main.js"), /v_flex\(\)\.size_full\(\)\.when\(props\(\)\?\.arrange !== "side", \(el\) => el\.border_t\(1\)\)/);
  assert.doesNotMatch(read("harns/mods/orchestrator-board/main.js"), /border_t\(/, "the board has no top border");
});
