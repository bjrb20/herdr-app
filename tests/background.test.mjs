import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { blankSession, parseReader, applyRead } from "../agent-chat/model/session.js";
import { bgState, bgRunning, BG_STALE_MS } from "../agent-chat/model/background.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = execFileSync("python3", [`${here}run_reader.py`], { encoding: "utf8" });
const at = hm => Date.parse(`2026-11-23T${hm}:00Z`);

/** The fixture read into a session, as the chat reads it: in one read, or line by line in `reads` reads. */
function session(reads = 1) {
  const s = blankSession();
  const lines = out.split("\n"), head = lines.filter(l => !/^(C|B|T|O|M|R|S)\|/.test(l)), body = lines.filter(l => /^(C|B|T|O|M|R|S)\|/.test(l));
  const size = Math.ceil(body.length / reads);
  for (let i = 0; i < reads; i++) applyRead(s, parseReader([...head.filter(l => i === 0 || !l.startsWith("RESET")), ...body.slice(i * size, (i + 1) * size)].join("\n")));
  return s;
}

const state = (s, id, now) => bgState(s.calls.get(id), s.meta, now);

for (const reads of [1, 5]) {
  test(`states after ${reads} read(s)`, () => {
    const s = session(reads), now = at("10:30");
    assert.equal(state(s, "toolu_build", now), "done");
    assert.equal(s.calls.get("toolu_build").end.summary, 'Background command "Build the app" completed (exit code 0)');
    assert.equal(state(s, "toolu_review", now), "done");
    assert.equal(state(s, "toolu_slow", now), "failed");
    assert.equal(state(s, "toolu_serve", now), "running");
    assert.equal(state(s, "toolu_stale", now), "stale", "started before the process restarted");
    assert.equal(bgRunning(s, now), 1);
  });
}

test("a running task goes stale after BG_STALE_MS", () => {
  const s = session();
  assert.equal(bgRunning(s, at("10:11") + BG_STALE_MS - 1000), 1);
  assert.equal(bgRunning(s, at("10:11") + BG_STALE_MS + 1000), 0);
});

test("each background launch is a row of its own, and each notification one line, once", () => {
  const rows = session().messages;
  const bg = rows.filter(r => r.kind === "bg").map(r => r.call.d);
  assert.deepEqual(bg, ["Watch the sources", "Build the app", "Review the diff", "Serve the app", "npm test"]);
  const notices = rows.filter(r => r.kind === "notice").map(r => r.text);
  assert.deepEqual(notices, [
    'Background command "Build the app" completed (exit code 0)',
    'Agent "Review the diff" finished',
    'Background command "Run the tests" failed with exit code 1',
    '"Watch the deploy": deploy is now live',
  ]);
  assert.ok(!rows.some(r => r.kind === "tools" && r.calls.some(c => c.bg)), "no background launch is folded into a group");
});

test("a new log clears running tasks", () => {
  const s = session();
  applyRead(s, parseReader("PATH|%2Fother.jsonl\nRESET\n"));
  assert.equal(bgRunning(s, at("10:30")), 0);
});
