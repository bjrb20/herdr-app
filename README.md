# agent-chat (pinned fork)

Upstream: https://github.com/azaeldrm/harns at a5b3e654296abfc1bf35f56bac03eff4f4c6d3c2, folder `mods/agent-chat/`.

The `agent-chat/` folder is the Herdr app mod. `RECIPE.md` and `LICENSE` are the upstream files.
This repository is local only. Do not push it.

## Local patch

- The chat never types into, clears or reads back an agent's input box: `mirror: false` for every adapter.
- `input-box.py` refuses every command except `step`, which only observes the prompt.
- The question card does not resize the agent's terminal to read a cut preview, and does not type into a prompt's text field.
- The model and effort controls are labels only. The chat never types `/model` or `/effort`.
- New sessions open on Terminal unless the shared key `herdr-chat.default-view` is `"chat"`.
- The `agent-chat.toggle` command (for `keys.json`) switches between Chat and Terminal.

## harns layout

`harns/` holds the harns layout from https://github.com/azaeldrm/harns at a5b3e654296abfc1bf35f56bac03eff4f4c6d3c2,
folder `layouts/harns/`. The `emulator` mod is left out. The layout uses the patched `agent-chat/` above, not the
upstream copy.

## harns patch

- `harns-status` no longer reads the Claude credentials file or the Keychain, calls `api.anthropic.com`, or starts
  `codex app-server`. The quota bars stay blank. `machine-sidebar` loses the same unused probe code.
- The layout has no emulator block, opens the chat stack on Terminal, and has a "Herdr layout" button under the
  brand that switches to `main-wide`.
- `harns.keys.json` holds the keys for the `layout:harns` section of `keys.json`: Super+L to `main-wide`,
  Super+N and Super+P for the next and previous machine. Alt+Left/Right are gone; `agent-chat.toggle` covers them.
