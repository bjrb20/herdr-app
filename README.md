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

## Orchestrator board panel

The `orchestrator-board` mod shows the orchestrator's board as a side panel. The default file is `~/repos/orchestrator-vault/board.md`, the default vault path of the orchestrator vault template. Physical Cmd+G (`ctrl-alt-cmd-g`) shows or hides it. The command is `layout.toggle` with the id `board`.

- Each agent has one row: its status, what comes next, and its PR as a link.
- The top line shows the age of the last sweep. After 30 minutes it also shows "Stale".
- A click on a row shows the terminal with the agent's name: its pane, or a peek when it has no pane.
- A click on a PR opens it in the browser.
- The color of a PR pill shows the PR's state. The panel gets the state with `gh pr view <url> --json state,isDraft,reviewDecision,mergeable,statusCheckRollup,title,baseRefName,headRefName`. The tooltip gives the state and the CI result.

  | Color | State |
  | --- | --- |
  | Green | Approved |
  | Purple | Merged |
  | Red | Merge conflict, CI failed or changes requested |
  | Amber | CI running |
  | Yellow | Review pending |
  | Grey | Draft, closed, or the state is not known |

  Green, red and amber come from the theme when the theme color has the correct hue. If not, the panel uses a fixed color. Approved is `#3fb950` with the Matte Black theme.
- A row with two or more PR URLs in its PR cell is a stack. It shows one pill, "stack (N)", in the worst state of its PRs. A PR with an unknown state counts as worse than approved or merged.
- Below a stack row, a list shows each PR of the stack: its pill and its title. The order is from the bottom to the top of the stack, from the base and head branches of each PR. If the branches do not make one chain, the list keeps the order of the board.
- The stack pill opens the bottom PR. GitHub gives no web URL for a stack, so the panel cannot link to the stack itself.
- The panel runs `gh` in the background, three calls at a time. It asks again for a PR after 2 minutes, and when the board text changes it asks for new PRs. It runs `gh` only while the board shows and the window is visible, and never during `herdr-app check`. If `gh` fails or there is no network, the pill is grey and the panel shows no error.
- The panel reads the file again every 5 seconds. It draws again when the text changed or a `gh` result came back. It never writes the file and reads nothing else in the vault.
- To use another file, put its path on the first line of `~/.config/herdr-app/board-path` (`$HERDR_APP_HOME/board-path`). A leading `~/` is the home folder. `install.sh` never writes this file, so each computer keeps its own path. Example:

  ```sh
  echo '~/repos/my-vault/board.md' > ~/.config/herdr-app/board-path
  ```
- The side area is a hidden `board` column at the end of the work row in `harns`, `main-wide` and `main-stacked`. While it is hidden, the layouts look as before.
- The side area has two arrangements. "Stacked" shows the board at the top and the review queue below it, 340 px wide. "Side by side" shows the board and the review queue next to each other, each with half of 720 px.
- The button at the top of the board panel switches the arrangement. Its label names the arrangement that a click gives. No key switches it. Cmd+G shows and hides the side area in both arrangements.
- Herdr cannot change a column to a row at run time, so the layout has both arrangements. The `board-arrange` stack shows `board-stacked` or `board-side`. Each arrangement has its own copy of the two panels. Herdr saves the selected arrangement and the width, so they stay after a reload.
- In `harns-mobile`, the board button at the right of the top bar opens the board as a full-width sheet. The X closes it. The phone sheet does not show the review queue.

## Review queue panel

The `review-queue` mod shows the team's PRs that wait for review, below the board in the same side area. Cmd+G shows or hides both. The data is `reviews.json`, which a review-queue tool writes.

- The file is `reviews.json` in the folder of the board file. To use another file, put its path on the first line of `~/.config/herdr-app/reviews-path`. `install.sh` never writes this file.
- The panel shows the same groups as the tool's summary: "Needs review" first, then "Approved, waiting to merge". PRs with the same Jira key, and PRs in one stack, stay together.
- Each PR has a dot. The dot uses the color of the board's PR pill for the same state:
  - Red: a reviewer requested changes.
  - Green: the PR needs no review. It is approved, with no owner still needed.
  - Yellow: the PR needs review.

  Inside a stack or Jira group, each PR has its own dot.
- Each PR shows its title, then repo#number, author, age, review state, CI and the code owners that still must approve. A third line shows what blocks it: changes requested, red CI, a merge conflict, behind its base, or the PR it is stacked on.
- A click on the title opens the PR's review post in the Slack channel. A click on the second line opens the PR on GitHub. The repo#number has the link color and an underline.
- `reviews.json` holds only the time stamp (`slack_ts`) of each Slack post. To make the link, the panel needs the channel's archive link. Put it on the first line of `~/.config/herdr-app/reviews-slack`. It is the channel link that Slack copies, up to and with the channel ID. `install.sh` never writes this file.
- If that file is missing, or a PR has no Slack post, a click on the title opens the PR on GitHub.
- The top line shows the age of the last update. After 30 minutes it also shows "Stale".
- If `reviews.config.json` is in the same folder, its `ignore_owners` list hides those owners, as in the tool.
- The panel reads the files again every 5 seconds and draws only when the text changed. It never writes them and never takes `reviews.lock`. A missing file shows "No review queue yet".

## config/

The live files that are not part of the upstream harns listing: `keys.json`, `settings.json`, the `main-wide` and
`main-stacked` layouts (with the agent chat), the `view-toggle` mod, the `links` mod (Super+O "Open link" popup), and the `osaka-jade` and `atom-one-dark` themes.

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
