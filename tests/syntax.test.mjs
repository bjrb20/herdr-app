import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Most mod tests read main.js as text, so a syntax error there passes them. node --check parses each file as a module.
// It reads stdin: on a .js path with no package.json, node --check exits 0 even when the file does not parse.
const mods = fileURLToPath(new URL("../harns/mods/", import.meta.url));

test("every mod file parses", () => {
  const files = readdirSync(mods, { recursive: true }).filter((f) => String(f).endsWith(".js"));
  assert.ok(files.length > 0);
  for (const f of files) {
    assert.doesNotThrow(() => execFileSync(process.execPath, ["--input-type=module", "--check"], { input: readFileSync(`${mods}${f}`), stdio: "pipe" }), `${f} does not parse`);
  }
});
