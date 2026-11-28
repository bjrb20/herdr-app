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

## Phone layout (harns-mobile)

`harns-mobile` is a one-column layout for phone-size windows, 360 to 480 px wide.

- The top bar has three controls: the agent list button, the name of the focused agent, and a Chat | Terminal switch.
  Each control is at least 44 px on each side.
- Tap the list button to open the agent list. It slides in over the whole width. Tap an agent to show it and close
  the list.
- In the phone layout, each agent line always shows its pin button. Hover is not necessary.
- The phone layout makes the send, stop and question-card buttons 44 px high. It hides the pane buttons that show
  only on hover.
- Swipe the agent list to scroll it.

The layout switches by window width:

1. If a `harns` window gets narrower than 600 px, it switches to `harns-mobile`.
2. If a `harns-mobile` window gets wider than 720 px, it switches back to `harns`.
3. A window that opens narrow starts on `harns-mobile`.

To turn off the switch, set the shared key `harness.mobile-auto` to `false`. To switch by hand, run
`herdr-app do layout.switch --name harns-mobile`, or `--name harns` to go back. A switch by hand stays until the
window crosses a line again.

Limits:

- Herdr builds for Linux arm64 (`linux-aarch64`, glibc), so it can run on a glibc phone OS.
- On Wayland, Herdr reads the pointer and the keyboard but not the touch screen. Start it under X11 or XWayland
  (`env -u WAYLAND_DISPLAY herdr-app`), where a tap arrives as a click. Nobody has tested this on a phone yet.
- The window cannot get narrower than about 470 px on macOS.
- The chat and the terminal scroll with the wheel only. A finger drag there selects text.

## Chat | Terminal per pane

Super+E (`agent-chat.toggle`) and the header switch act on the focused pane only. The other panes keep their view.

- Herdr gives a pane one body for its whole life: a terminal or a mod. So Chat puts a chat pane (an `agent-chat` mod pane) in the place of the agent's terminal pane.
- The agent keeps running without a pane (`terminal.park`). Terminal gives it its pane back (`terminal.keep`) and closes the chat pane.
- Herdr saves mod panes with their tab. A pane keeps its view across focus changes, layout switches and restarts.
- The shared key `herdr-chat.panes` maps each chat pane to its agent. The sidebar and the phone bar read it.
- `agent-chat.chat-beside` opens a chat pane to the right of the focused agent's terminal pane, and the terminal pane stays. Bind it in `keys.json` to use it.
- A terminal can have only one pane. So one agent can show as a terminal in one pane and as a chat in another pane only through `agent-chat.chat-beside`.
- A chat pane has no close button: closing it would leave its agent with no pane. If a chat pane closes some other way, open the agent from the agent list.
- While an agent shows as a chat, core keep is off for it. If herdr-core stops, the agent ends and is not replaced by a shell.
- A chat pane closes 3 seconds after its agent on this computer ends.
- `herdr-chat.panes` stays on the computer that made the chat pane. So Chat also labels the agent `herdr-chat.tab=<tab id>`, and Terminal removes the label. Other computers read it and keep the agent in their sidebar, in that tab. A click there peeks at it and leaves the layout alone. Both computers need this version.

## Orchestrator board panel

A side panel shows the orchestrator's board, `~/repos/orchestrator-vault/board.md`. Physical Cmd+G (`ctrl-alt-cmd-g`) shows or hides it. The command is `layout.toggle` with the id `board`.

- Each agent has one row: its status, what comes next, and its PR as a link.
- The top line shows the age of the last sweep. After 30 minutes it also shows "Stale".
- A click on a row shows the terminal with the agent's name: its pane, its chat pane, or a peek when it has no pane.
- A click on a PR opens it in the browser.
- The panel reads the file again every 5 seconds and draws only when the text changed. It never writes the file and reads nothing else in the vault.
- The shared key `harness.board-path` sets another file. Mods can read files only under the home folder.
- The panel is a hidden `board` block at the end of the work row in `harns`, `main-wide` and `main-stacked`. While it is hidden, the layouts look as before.
- In `harns-mobile`, the board button at the right of the top bar opens it as a full-width sheet. The X closes it.

## config/

The live files that are not part of the upstream harns listing: `keys.json`, `settings.json`, the `main-wide` and
`main-stacked` layouts (with the agent chat), the `view-toggle` mod, and the `osaka-jade` and `atom-one-dark` themes.

## Local patch

- The chat never types into, clears or reads back an agent's input box: `mirror: false` for every adapter.
- `input-box.py` refuses every command except `step`, which only observes the prompt.
- The question card does not resize the agent's terminal to read a cut preview, and does not type into a prompt's text field.
- The model and effort controls are labels only. The chat never types `/model` or `/effort`.
- New agents open on Terminal.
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
