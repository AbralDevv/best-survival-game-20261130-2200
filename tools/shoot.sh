#!/bin/bash
# Renders each scene in shots.json from the running game (node serve.ts --port 8099) with headless Chrome.
cd "$(dirname "$0")/.."
CH=$(ls /home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/*/chrome-headless-shell)
mkdir -p screenshots
node -e '
const s=require("./shots.json");for(const x of s)console.log(x.name+" "+x.query)' | while read n qs; do
  $CH --no-sandbox --disable-gpu --hide-scrollbars --window-size=960,540 --virtual-time-budget=4000 \
    --screenshot="$PWD/screenshots/$n" "http://127.0.0.1:8099/$qs" >/dev/null 2>&1
  ls -l "screenshots/$n"
done
