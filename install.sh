#!/bin/sh
# Installs this setup into the Herdr app's config folder ($HERDR_APP_HOME, else ~/.config/herdr-app).
# A file that exists there and differs is kept as <file>.bak-<time> before it is replaced.
set -eu

src=$(cd "$(dirname "$0")" && pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
stamp=$(date +%Y%m%d-%H%M%S)

put() {
  mkdir -p "$(dirname "$2")"
  if [ -e "$2" ] && ! cmp -s "$1" "$2"; then cp -p "$2" "$2.bak-$stamp"; fi
  cp "$1" "$2"
}

tree() {
  (cd "$1" && find . -type f ! -name gpui-kit.d.ts ! -name jsconfig.json ! -name '*.bak-*' ! -name .gitignore \
    ! -path '*/__pycache__/*') | while read -r f; do put "$1/$f" "$2/${f#./}"; done
}

tree "$src/agent-chat" "$home/mods/agent-chat"
for mod in "$src"/harns/mods/* "$src"/config/mods/*; do tree "$mod" "$home/mods/$(basename "$mod")"; done
tree "$src/harns/brand-assets" "$home/brand-assets"
put "$src/harns/layouts/harns.json" "$home/layouts/harns.json"
put "$src/harns/layouts/harns.svg" "$home/layouts/harns.svg"
put "$src/harns/layouts/harns-mobile.json" "$home/layouts/harns-mobile.json"
put "$src/harns/layouts/harns-mobile.svg" "$home/layouts/harns-mobile.svg"
tree "$src/config/layouts" "$home/layouts"
put "$src/themes/matte-black.json" "$home/themes/matte-black.json"
put "$src/harns/themes/harness.json" "$home/themes/harness.json"
tree "$src/config/themes" "$home/themes"
put "$src/config/keys.json" "$home/keys.json"
put "$src/config/settings.json" "$home/settings.json"
[ -e "$home/programs.json" ] || put "$src/harns/programs.json" "$home/programs.json"

if command -v herdr-app >/dev/null 2>&1; then
  for mod in agent-chat "$src"/harns/mods/* "$src"/config/mods/*; do herdr-app check "$home/mods/$(basename "$mod")"; done
fi
echo "Installed into $home. Switch to the harns layout with: herdr-app do layout.switch --name harns"
