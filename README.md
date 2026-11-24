# agent-chat (pinned fork)

Upstream: https://github.com/azaeldrm/harns at a5b3e654296abfc1bf35f56bac03eff4f4c6d3c2, folder `mods/agent-chat/`.

The `agent-chat/` folder is the Herdr app mod. `RECIPE.md` and `LICENSE` are the upstream files.
This repository holds a Herdr app setup: the patched mods, the harns layout, the Matte Black theme,
and the config files in `config/`.

## Install on a new machine

1. Install the Herdr app, then open it once so that it writes `~/.config/herdr-app`.
2. Clone this repository.
3. Run `./install.sh` from the clone. It copies the setup into `~/.config/herdr-app`, or into `$HERDR_APP_HOME` if
   you set it. If a file there differs, the script keeps the old file as `<file>.bak-<time>`.
4. Run `herdr-app do layout.switch --name harns`.

`install.sh` is the map from this repository to the config folder. Change files here, then run `./install.sh`.
The script does not copy app state: `shared.json`, `view.json`, `window.json`, `data/`, `telemetry/` and
`layouts/.state/` stay on each machine.

## config/

The live files that are not part of the upstream harns listing: `keys.json`, `settings.json`, the `main-wide` and
`main-stacked` layouts (with the agent chat), the `view-toggle` mod, and the `osaka-jade` and `atom-one-dark` themes.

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
