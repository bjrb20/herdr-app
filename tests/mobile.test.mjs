import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { layoutFor, desktopWidth, DESKTOP, MOBILE, MOBILE_BELOW, DESKTOP_ABOVE, MIN_REAL, SETTLE_MS } from "../harns/mods/harns-mobile/width-switch.js";
import { TAP, barState, barControls, find } from "../harns/mods/harns-mobile/bar.js";
import { isTouch, drawerOpen, tap, swipeTo, SWIPE } from "../harns/mods/machine-sidebar/touch.js";

const both = [DESKTOP, MOBILE];
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const mobile = JSON.parse(read("harns/layouts/harns-mobile.json"));
const desktop = JSON.parse(read("harns/layouts/harns.json"));

test("the desktop layout switches to the phone one below the line", () => {
  assert.equal(layoutFor(DESKTOP, 400, both), MOBILE);
  assert.equal(layoutFor(DESKTOP, MOBILE_BELOW - 1, both), MOBILE);
  assert.equal(layoutFor(DESKTOP, MOBILE_BELOW, both), null);
  assert.equal(layoutFor(DESKTOP, 2540, both), null);
});

test("the phone layout switches back only above the higher line", () => {
  assert.equal(layoutFor(MOBILE, 400, both), null);
  assert.equal(layoutFor(MOBILE, 650, both), null);
  assert.equal(layoutFor(MOBILE, DESKTOP_ABOVE, both), null);
  assert.equal(layoutFor(MOBILE, DESKTOP_ABOVE + 1, both), DESKTOP);
});

test("a width between the lines keeps whichever layout shows", () => {
  for (const w of [MOBILE_BELOW, 650, DESKTOP_ABOVE]) {
    assert.equal(layoutFor(DESKTOP, w, both), null);
    assert.equal(layoutFor(MOBILE, w, both), null);
  }
});

test("no switch for a width that is not a real window, a missing layout, another layout or the switch turned off", () => {
  assert.equal(layoutFor(DESKTOP, 0, both), null);
  assert.equal(layoutFor(DESKTOP, MIN_REAL - 1, both), null);
  assert.equal(layoutFor(DESKTOP, NaN, both), null);
  assert.equal(layoutFor(DESKTOP, 400, [DESKTOP]), null);
  assert.equal(layoutFor(MOBILE, 1200, [MOBILE]), null);
  assert.equal(layoutFor("main-wide", 400, [...both, "main-wide"]), null);
  assert.equal(layoutFor(DESKTOP, 400, both, false), null);
});

test("the lines leave a gap, and a width must hold briefly before a switch", () => {
  assert.ok(DESKTOP_ABOVE - MOBILE_BELOW >= 100);
  assert.ok(MOBILE_BELOW > 480, "a portrait phone is below the line");
  assert.ok(SETTLE_MS >= 200 && SETTLE_MS <= 1000);
});

test("each mod checks the width from a timer started in init, and only while its own layout shows", () => {
  for (const [file, layout, node] of [["harns/mods/harns-mobile/main.js", "MOBILE", "mobile-bar"], ["harns/mods/harns-status/main.js", "DESKTOP", "status"]]) {
    const src = read(file);
    assert.match(src, /cx\.timer\.every\(250, \(\) => this\.checkWidth\(\)\)/, file);
    assert.ok(src.includes(`shared("layout") === ${layout} && Boolean(find(layout(), "${node}"))`), file);
    assert.match(src, /\.on_size_change\(\(size, cx\) => this\.watchWidth\(size\.width, cx\)\)/, file);
  }
});

test("the desktop window width counts the sidebar only while it shows", () => {
  assert.equal(desktopWidth(300, { size: { px: 268 } }), 569);
  assert.equal(desktopWidth(300, { size: { px: 268 }, hidden: true }), 300);
  assert.equal(desktopWidth(300, null), 300);
  assert.equal(layoutFor(DESKTOP, desktopWidth(300, { size: { px: 268 } }), both), MOBILE);
});

test("every bar control is a tap target of at least 44 px", () => {
  for (const drawer of [false, true]) for (const view of ["chat", "terminal"]) for (const canChat of [false, true]) {
    for (const c of barControls({ drawer, view, canChat })) {
      assert.ok(c.w >= TAP && c.h >= TAP, `${c.id} is ${c.w}x${c.h}`);
      assert.ok(c.label, `${c.id} has a label`);
    }
  }
});

test("the menu button opens and closes the agent list", () => {
  const [open] = barControls({ drawer: false, view: "terminal", canChat: true });
  assert.deepEqual(open.command, ["layout.select", { stack: "mobile-body", child: "drawer" }]);
  const shut = barControls({ drawer: true, view: "terminal", canChat: true });
  assert.equal(shut.length, 1);
  assert.deepEqual(shut[0].command, ["layout.select", { stack: "mobile-body", child: "chat-view" }]);
});

test("the Chat | Terminal switch toggles only toward the view that does not show", () => {
  const [, chat, term] = barControls({ drawer: false, view: "terminal", canChat: true });
  assert.deepEqual(chat.command, ["agent-chat.toggle", {}]);
  assert.equal(term.command, null);
  assert.equal(term.on, true);
  const [, chat2, term2] = barControls({ drawer: false, view: "chat", canChat: true });
  assert.equal(chat2.command, null);
  assert.deepEqual(term2.command, ["agent-chat.toggle", {}]);
});

test("Chat is off for a terminal the chat cannot show", () => {
  const [, chat] = barControls({ drawer: false, view: "terminal", canChat: false });
  assert.equal(chat.enabled, false);
  assert.equal(chat.command, null);
});

test("the bar reads its state from the phone layout", () => {
  assert.deepEqual(barState(mobile), { drawer: false, board: false, view: "terminal" });
  const open = structuredClone(mobile);
  find(open, "mobile-body").active = "drawer";
  find(open, "chat-view").active = "chat-panel";
  assert.deepEqual(barState(open), { drawer: true, board: false, view: "chat" });
  assert.equal(drawerOpen(open), true);
});

test("the phone layout is one column: the bar, then a stack of the chat view, the agent list and the board", () => {
  assert.equal(mobile.type, "column");
  assert.deepEqual(mobile.children.map((c) => c.id), ["mobile-bar", "mobile-body"]);
  assert.ok(mobile.children[0].size.px >= TAP);
  const body = find(mobile, "mobile-body");
  assert.equal(body.type, "stack");
  assert.deepEqual(body.children.map((c) => c.id), ["chat-view", "drawer", "board"]);
  assert.deepEqual(find(mobile, "board").content, { mod: "orchestrator-board", props: { sheet: true } });
  assert.equal(find(mobile, "drawer").content.mod, "machine-sidebar");
  assert.deepEqual(find(mobile, "chat-view"), find(desktop, "chat-view"));
  assert.equal(find(mobile, "sidebar"), null, "no sidebar node: machine-sidebar would draw its narrow rail");
});

test("touch mode is the phone layout only, and desktop sizes stay as they were", () => {
  assert.equal(isTouch(mobile), true);
  assert.equal(isTouch(desktop), false);
  assert.equal(tap(true, 14), TAP);
  assert.equal(tap(true, 56), 56);
  assert.equal(tap(false, 14), 14);
});

test("a swipe moves the list within its room", () => {
  assert.equal(swipeTo(0, -100, 500), 100);
  assert.equal(swipeTo(100, 300, 500), 0);
  assert.equal(swipeTo(400, -300, 500), 500);
  assert.equal(swipeTo(0, -50, 0), 0);
  assert.ok(SWIPE > 0 && SWIPE < TAP);
});

test("each mod's copy of a shared helper is the same file", () => {
  assert.equal(read("harns/mods/harns-status/width-switch.js"), read("harns/mods/harns-mobile/width-switch.js"));
  assert.equal(read("agent-chat/touch.js"), read("harns/mods/machine-sidebar/touch.js"));
  assert.equal(read("harns/mods/orchestrator-board/open-url.js"), read("harns/mods/review-queue/open-url.js"));
  assert.equal(read("harns/mods/orchestrator-board/pr-state.js"), read("harns/mods/review-queue/pr-state.js"));
});

test("the sidebar's pin button is a 44 px tap target on touch and shows without hover", () => {
  const src = read("harns/mods/machine-sidebar/main.js");
  assert.match(src, /id\(`pin-\$\{address\}`\)\.size\(tap\(this\.touch, 14\)\)/);
  assert.match(src, /this\.touch \? h_flex\(\)\.flex_none\(\)\.gap\(2\)\.items_center\(\)\.child\(mark\)\.child\(pin\)/);
  assert.match(src, /this\.touch \? h_flex\(\)\.flex_none\(\)\.gap\(2\)\.items_center\(\)\.child\(this\.status\(t, a\)\)\.child\(this\.pinButton/);
});
