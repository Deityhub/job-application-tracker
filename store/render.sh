#!/bin/sh
# Regenerates the store images in store/images/ from store/screenshots/*.html.
# Screenshots are self-contained HTML (inline CSS replicating the extension UI),
# so no extension build or fake chrome.* API is needed. Needs Google Chrome.
# Run from anywhere: store/render.sh
set -e
STORE="$(cd "$(dirname "$0")" && pwd)"
OUT="$STORE/images"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"

mkdir -p "$OUT"

# shot <html file> <width,height> <output file> [transparent]
shot() {
  bg=""
  [ "${4:-}" = transparent ] && bg="--default-background-color=00000000"
  "$CHROME" --headless --disable-gpu --hide-scrollbars $bg \
    --blink-settings=preferredColorScheme=1 \
    --virtual-time-budget=3000 --window-size="$2" --screenshot="$OUT/$3" \
    "file://$STORE/screenshots/$1" >/dev/null 2>&1
  echo "store/images/$3"
}

shot "screenshot-1-popup.html"      1280,800 screenshot-1.png
shot "screenshot-2-dashboard.html"  1280,800 screenshot-2.png
shot "screenshot-3-view-job.html"   1280,800 screenshot-3.png
shot "screenshot-4-update-job.html" 1280,800 screenshot-4.png
shot "promo.html"                   560,280  promo-small-440x280.png
shot "logo.html"                    300,300  logo-300.png transparent

echo "done"
