import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chatPanes, viewOf, toggleStep, newChatPane, chatPaneOf, pruned, agentOfPane, missingTabLabels, chatProps, pinAddress } from "../agent-chat/panes.js";
import { barState, barControls, chatAgentOf } from "../harns/mods/harns-mobile/bar.js";
import { withParked } from "../harns/mods/machine-sidebar/parked.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const supported = (app) => app === "claude-code";
const term = (pane, terminal, extra = {}) => ({ pane, terminal, tab: "tb1", app: "claude-code", name: null, focused: false, ...extra });
const chatPane = (pane, extra = {}) => ({ pane, terminal: null, mod: "agent-chat", tab: "tb1", focused: false, ...extra });
const views = (panes, map) => Object.fromEntries(panes.map((p) => [p.pane, viewOf(p, map)]));
const step = (pane, panes, map, chatOn = true) => toggleStep({ pane, panes, map, chatOn, supported });

test("a toggle acts on the focused pane only", () => {
  const panes = [term("pA", "t1", { focused: true }), term("pB", "t2")];
  assert.deepEqual(step("pA", panes, {}), { kind: "chat", pane: "pA", terminal: "t1", tab: "tb1", name: null });
  assert.deepEqual(step("pB", panes, {}), { kind: "chat", pane: "pB", terminal: "t2", tab: "tb1", name: null });
});

test("two panes of one split show different views", () => {
  const map = { pM: { terminal: "t2", id: "x", tab: "tb1" } };
  const panes = [term("pA", "t1"), chatPane("pM", { focused: true })];
  assert.deepEqual(views(panes, map), { pA: "terminal", pM: "chat" });
  // The chat pane goes back to its own agent's terminal; the terminal pane is left alone.
  assert.deepEqual(step("pM", panes, map), { kind: "terminal", pane: "pM", terminal: "t2", shown: null });
  // A toggle on the terminal pane opens a chat for its agent only; the chat pane stays.
  assert.equal(step("pA", panes, map).terminal, "t1");
});

test("a pane keeps its view after a focus change", () => {
  const map = { pM: { terminal: "t2", id: "x", tab: "tb1" } };
  const before = [term("pA", "t1", { focused: true }), chatPane("pM")];
  const after = [term("pA", "t1"), chatPane("pM", { focused: true })];
  assert.deepEqual(views(before, map), views(after, map));
});

test("a pane keeps its view after a layout switch: the view lives in the tab, not in the layout", () => {
  const map = { pM: { terminal: "t2", id: "x", tab: "tb1" } };
  const panes = [term("pA", "t1"), chatPane("pM", { focused: true })];
  const layoutNames = ["harns", "main-wide", "main-stacked", "harns-mobile"];
  for (const name of layoutNames) {
    const tree = JSON.parse(name.startsWith("main") ? read(`config/layouts/${name}.json`) : read(`harns/layouts/${name}.json`));
    const tab = JSON.stringify(tree).match(/"content":\{"tab":"active","pane":\{"header":\{"content":\{"mod":"agent-chat"\}/);
    assert.ok(tab, `${name} draws the agent-chat header on each pane, so the toggle has a copy per pane`);
    assert.deepEqual(views(panes, map), { pA: "terminal", pM: "chat" }, name);
  }
  // The phone bar reads the focused pane, whatever the stack says.
  const mobile = JSON.parse(read("harns/layouts/harns-mobile.json"));
  assert.equal(barState(mobile, chatAgentOf(map, "pM")).view, "chat");
  assert.equal(barState(mobile, chatAgentOf(map, "pA")).view, "terminal");
});

test("a chat pane opened beside the agent's terminal goes back by closing", () => {
  const map = { pM: { terminal: "t1", id: "x", tab: "tb1" } };
  const panes = [term("pA", "t1"), chatPane("pM", { focused: true })];
  assert.deepEqual(step("pM", panes, map), { kind: "terminal", pane: "pM", terminal: "t1", shown: "pA" });
});

test("no toggle for a shell, another mod, or with the chat off", () => {
  assert.equal(step("pS", [term("pS", "t9", { app: null })], {}), null);
  assert.equal(step("pF", [{ pane: "pF", terminal: null, mod: "markdown-files", tab: "tb1" }], {}), null);
  assert.equal(step("pA", [term("pA", "t1")], {}, false), null);
  assert.equal(step("gone", [term("pA", "t1")], {}), null);
  // An agent-chat mod pane the registry doesn't know is not a chat pane.
  assert.equal(viewOf(chatPane("pX"), {}), null);
});

test("the split's new chat pane is found by its tab", () => {
  const before = new Set(["pA", "pB"]);
  const now = [term("pA", "t1"), term("pB", "t2"), chatPane("pOther", { tab: "tb2" }), chatPane("pNew")];
  assert.equal(newChatPane(before, now.filter((p) => p.pane !== "pNew"), "tb1"), null);
  assert.equal(newChatPane(new Set([...before, "pOther"]), now, "tb1"), "pNew");
});

test("the registry drops gone chat panes only where their tab is loaded", () => {
  const map = { pM: { terminal: "t2", tab: "tb1" }, pGone: { terminal: "t3", tab: "tb1" }, pLater: { terminal: "t4", tab: "tb9" } };
  const out = pruned(map, [term("pA", "t1"), chatPane("pM")]);
  assert.deepEqual(Object.keys(out).sort(), ["pLater", "pM"]);
  assert.deepEqual(chatPanes({ ok: { terminal: "t1" }, bad: { terminal: "" }, worse: null }), { ok: { terminal: "t1" } });
});

test("an agent's chat pane, the focused one first", () => {
  const map = { p1: { terminal: "t2" }, p2: { terminal: "t2" } };
  assert.equal(chatPaneOf(map, [chatPane("p1"), chatPane("p2")], "t2"), "p1");
  assert.equal(chatPaneOf(map, [chatPane("p1"), chatPane("p2", { focused: true })], "t2"), "p2");
  assert.equal(chatPaneOf(map, [chatPane("p1")], "t5"), null);
  assert.equal(agentOfPane(chatPane("p1"), map), "t2");
  assert.equal(agentOfPane(term("pA", "t1"), map), "t1");
});

test("an agent shown as a chat is listed again, in its chat pane's tab", () => {
  const map = { pM: { terminal: "t2", tab: "tb1" } };
  const live = [term("pA", "t1"), chatPane("pM", { focused: true })];
  const terms = [{ address: "t1", state: "live" }, { address: "t2", state: "live", status: "idle", agent: "claude-code", title: "Claude Code", program: { name: "Claude Code" } }];
  const spaces = [{ id: "sp1", name: "work", tabs: [{ id: "tb0", name: "a" }, { id: "tb1", name: "b" }] }];
  const list = [{ address: "t1", pane: "pA", tab: "tb1", focused: false }];
  const out = withParked(list, map, terms, live, spaces);
  assert.equal(out.length, 2);
  assert.equal(out[0], list[0]);
  assert.deepEqual({ ...out[1], program: undefined }, {
    address: "t2", pane: "pM", space: "sp1", space_name: "work", tab: "tb1", tab_index: 1, tab_name: "b", status: "idle",
    app: "claude-code", program: undefined, title: "Claude Code", pane_name: null, seq: 0, pinned: false, focused: true, chatPane: true,
  });
  // An agent herdr still lists without a pane (a chat opened beside it doesn't park it) gets the chat pane.
  assert.equal(withParked([{ address: "t2", pane: null, focused: false }], map, terms, live, spaces)[0].pane, "pM");
  // A finished agent and an empty registry add nothing.
  assert.equal(withParked(list, map, [{ address: "t2", state: "finished" }], live, spaces).length, 1);
  assert.equal(withParked(list, undefined, terms, live, spaces), list);
});

test("an agent another computer shows as a chat is listed from its label, with no pane", () => {
  const spaces = [{ id: "remote/sp1", name: "orchestrator", tabs: [{ id: "remote/tb1", name: "orchestrator" }] }];
  const parked = (extra = {}) => ({ address: "remote/t3", state: "live", status: "error", agent: "claude-code", labels: { "herdr-chat.tab": "tb1" }, ...extra });
  // No registry here at all: the label is enough.
  const [a] = withParked([], undefined, [parked()], [], spaces);
  assert.deepEqual([a.address, a.space, a.tab, a.pane, a.elsewhere, a.status], ["remote/t3", "remote/sp1", "remote/tb1", null, true, "error"]);
  // This computer's own agent uses bare ids.
  const local = [{ id: "sp2", name: "x", tabs: [{ id: "tb2" }] }];
  assert.equal(withParked([], {}, [parked({ address: "t3", labels: { "herdr-chat.tab": "tb2" } })], [], local)[0].tab, "tb2");
  // Back in a terminal pane, finished, an unknown tab, or listed already: nothing is added.
  for (const t of [parked({ labels: { "herdr-chat.tab": "tb1", "herdr.tab": "tb1" } }), parked({ state: "finished" }), parked({ labels: { "herdr-chat.tab": "tb9" } }), parked({ labels: {} })])
    assert.deepEqual(withParked([], {}, [t], [], spaces), []);
  assert.equal(withParked([{ address: "remote/t3", pane: "p1" }], {}, [parked()], [], spaces).length, 1);
  // This computer's own chat pane wins over the label.
  const own = withParked([], { pM: { terminal: "remote/t3", tab: "remote/tb1" } }, [parked()], [chatPane("pM", { tab: "remote/tb1" })], spaces);
  assert.equal(own.length, 1);
  assert.equal(own[0].pane, "pM");
});

test("a chat pane's agent gets the tab label until it has it", () => {
  const map = { pM: { terminal: "remote/t3", tab: "remote/tb1" } };
  const t = (labels, state = "live") => [{ address: "remote/t3", state, labels }];
  assert.deepEqual(missingTabLabels(map, t({}), "herdr-chat.tab"), [["remote/t3", "tb1"]]);
  assert.deepEqual(missingTabLabels(map, t({ "herdr-chat.tab": "tb1" }), "herdr-chat.tab"), []);
  // In a terminal pane (a chat opened beside it), finished, or not heard from: no label.
  assert.deepEqual(missingTabLabels(map, t({ "herdr.tab": "tb1" }), "herdr-chat.tab"), []);
  assert.deepEqual(missingTabLabels(map, t({}, "finished"), "herdr-chat.tab"), []);
  assert.deepEqual(missingTabLabels(map, [], "herdr-chat.tab"), []);
  // Two chat panes of one agent don't take turns rewriting it.
  const two = { ...map, pN: { terminal: "remote/t3", tab: "remote/tb2" } };
  assert.deepEqual(missingTabLabels(two, t({ "herdr-chat.tab": "tb2" }), "herdr-chat.tab"), []);
});

test("agent-chat and machine-sidebar carry the same parked.js", () => {
  assert.equal(read("agent-chat/parked.js"), read("harns/mods/machine-sidebar/parked.js"));
});

test("the phone bar's Chat | Terminal runs the same toggle", () => {
  const [, chat, terminal] = barControls({ drawer: false, view: "chat", canChat: true });
  assert.equal(chat.command, null);
  assert.deepEqual(terminal.command, ["agent-chat.toggle", {}]);
  assert.equal(chatAgentOf({ pM: { terminal: "t2" } }, "pM"), "t2");
  assert.equal(chatAgentOf(undefined, "pM"), null);
});

test("the toggle code: one copy acts, keys stay", () => {
  const main = read("agent-chat/main.js");
  assert.match(main, /c === "toggle"\) await this\.toggleView\(cx\)/);
  assert.match(main, /if \(!this\.asHeader \|\| props\(\)\?\.pane !== step\.pane\) return;/, "only the pane's own header opens its chat");
  assert.match(main, /chatEntry\(map, step\.pane\)\?\.id !== this\.pinId/, "only the chat pane itself closes");
  assert.doesNotMatch(main, /applyView/, "the stack no longer flips by the agent's remembered view");
  const keys = JSON.parse(read("config/keys.json"));
  assert.ok(JSON.stringify(keys).includes("agent-chat.toggle"), "Super+E still runs agent-chat.toggle");
  assert.match(read("agent-chat/terminal.js"), /const pin = pinned\(\);/, "a chat pane shows its own agent");
  assert.match(read("agent-chat/pane-chat.js"), /props: chatProps\(step\.terminal, step\.tab, id\)/, "the split writes props every computer can read");
  const effects = read("agent-chat/pane-chat.js");
  // Herdr gives a removed pane's room to the pane before it: each new pane goes first, so the place keeps its size.
  assert.match(effects, /run\("pane\.swap", \{ pane, target: step\.pane \}\); run\("terminal\.park"/);
  assert.match(effects, /run\("pane\.swap", \{ pane: back\.pane, target: step\.pane \}\);\n  run\("pane\.close"/);
});

test("a chat pane made on another computer shows its agent on the agent's own computer", () => {
  // mac1's view: its own ids have no prefix. The laptop's view: mac1's ids start with "mac1/".
  const here = [{ id: "sp1", machine: null, tabs: [{ id: "tbA" }] }];
  const laptop = [{ id: "mac1/sp1", machine: "mac1", tabs: [{ id: "mac1/tbA" }] }, { id: "sp9", machine: null, tabs: [{ id: "tbL" }] }];
  // The laptop opens the chat of mac1's t8: the props hold mac1's own names.
  const p = chatProps("mac1/t8", "mac1/tbA", "x");
  assert.deepEqual(p, { chat: "t8", tab: "tbA", id: "x" });
  assert.equal(pinAddress(p, here, [{ address: "t8" }], ["linux1"]), "t8");
  assert.equal(pinAddress(p, laptop, [{ address: "t8" }, { address: "mac1/t8" }], ["mac1"]), "mac1/t8", "not the laptop's own t8");
  assert.deepEqual(chatProps("t42", "tb1", "y"), { chat: "t42", tab: "tb1", id: "y" });
  // Older props: the maker's address only. On mac1, "mac1/t8" is t8 (mac1 is no remote machine there).
  assert.equal(pinAddress({ chat: "mac1/t8" }, here, [{ address: "t8" }], ["linux1", "mac2"]), "t8");
  assert.equal(pinAddress({ chat: "linux1/t2" }, here, [], ["linux1"]), "linux1/t2", "a remote machine's agent stays remote");
  assert.equal(pinAddress({ chat: "t42" }, here, [], []), "t42");
  assert.equal(pinAddress({}, here, [], []), null);
  // The tab isn't loaded yet: the address alone decides.
  assert.equal(pinAddress({ chat: "t8", tab: "tbZ" }, here, [], []), "t8");
});
