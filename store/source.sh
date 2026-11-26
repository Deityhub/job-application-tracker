#!/bin/sh
# Packages the non-minified source code of the Job Tracker extension into
# store/source/ so store reviewers (Chrome Web Store, Firefox AMO, Edge) can
# review readable TypeScript/JSX/CSS instead of minified Vite bundles.
#
# Usage: ./store/source.sh   (run from the repo root)
# Output: store/source/  — a complete, reviewable source tree
#         store/source.zip — optional zip for stores that require a single file
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/store/source"
ZIP="$ROOT/store/source.zip"

echo "Cleaning previous source output..."
rm -rf "$OUT" "$ZIP"
mkdir -p "$OUT"

echo "Copying source files..."
# Application source (TypeScript, JSX, CSS — human readable, not minified)
cp -R "$ROOT/src" "$OUT/"

# Extension manifests (readable JSON)
cp "$ROOT/public/manifest.json" "$OUT/manifest.chrome.json"
cp "$ROOT/manifest.firefox.json" "$OUT/manifest.firefox.json"

# Build & tool configs (reviewers may need these to rebuild from source)
cp "$ROOT/vite.config.ts" "$OUT/"
cp "$ROOT/vite.config.firefox.ts" "$OUT/"
cp "$ROOT/tsconfig.json" "$OUT/"
cp "$ROOT/tsconfig.node.json" "$OUT/"
cp "$ROOT/postcss.config.js" "$OUT/"
cp "$ROOT/tailwind.config.js" "$OUT/"
cp "$ROOT/eslint.config.mjs" "$OUT/"
cp "$ROOT/vitest.config.ts" "$OUT/"

# Project metadata
cp "$ROOT/package.json" "$OUT/"
cp "$ROOT/LICENSE" "$OUT/"
cp "$ROOT/README.md" "$OUT/"
cp "$ROOT/privacy.md" "$OUT/"

# Icons (PNG source assets, referenced by the manifests)
mkdir -p "$OUT/assets/icons"
cp -R "$ROOT/assets/icons/." "$OUT/assets/icons/"

# Remove anything that shouldn't ship to reviewers
rm -f "$OUT/.env" 2>/dev/null || true
find "$OUT" -name node_modules -type d -prune -exec rm -rf {} + 2>/dev/null || true
find "$OUT" -name .git -type d -prune -exec rm -rf {} + 2>/dev/null || true

# Write a reviewer-facing README explaining how to build & load from source
cat > "$OUT/REVIEWER-README.md" <<'EOF'
# Job Application Tracker — Source for Store Review

This directory contains the **non-minified source code** of the Job Application
Tracker browser extension (Chrome/Edge/Firefox, Manifest V3). It is provided
for store review so reviewers can inspect readable TypeScript/JSX/CSS instead
of minified Vite bundles.

## What's included

| Path | Contents |
|------|----------|
| `src/` | All extension source: popup, options dashboard, background service worker, content scripts, shared types/utils/components |
| `manifest.chrome.json` | Chrome/Edge manifest (Manifest V3) |
| `manifest.firefox.json` | Firefox manifest (Manifest V3) |
| `assets/icons/` | Extension icon PNGs (16, 32, 48, 96, 128) |
| `vite.config.ts` | Vite build config (Chrome/Edge) |
| `vite.config.firefox.ts` | Vite build config (Firefox) |
| `tsconfig.json` | TypeScript config |
| `package.json` | Dependencies and scripts |
| `eslint.config.mjs`, `postcss.config.js`, `tailwind.config.js`, `vitest.config.ts` | Tool configs |
| `privacy.md` | Privacy policy |
| `LICENSE` | MIT license |

## How to build from source

1. Install dependencies:
   ```
   npm install
   ```

2. Build for Chrome/Edge:
   ```
   npm run build          # → dist/chrome/
   ```

3. Build for Firefox:
   ```
   npm run build:firefox  # → dist/firefox/
   ```

4. Load the unpacked extension:
   - Chrome/Edge: `chrome://extensions/` → Developer mode → Load unpacked → select `dist/chrome/`
   - Firefox: `about:debugging` → This Firefox → Load Temporary Add-on → select `dist/firefox/manifest.firefox.json`

## How to run tests and checks

```
npm run ci:validate   # lint + typecheck + tests
npm run test          # vitest
npm run typecheck     # tsc --noEmit
npm run lint          # eslint
```

## Notes for reviewers

- No code is minified or obfuscated in this source tree. Minification only
  happens during the Vite build step (production mode).
- All data is stored locally via `chrome.storage.local`; no remote servers.
- The extension requests host permissions only for supported job sites
  (LinkedIn, Indeed, Glassdoor, Wellfound, Lever, Greenhouse, Workday).
- Privacy policy: `privacy.md` (also published at the gist URL in `LISTING.md`).
EOF

echo ""
echo "Done. Source tree ready at: $OUT"

# Optional: create a zip for stores that require a single file upload
if command -v zip >/dev/null 2>&1; then
  (cd "$ROOT/store" && zip -r "$ZIP" source -x 'source/.git/*' 'source/node_modules/*' >/dev/null 2>&1)
  echo "Zip created at: $ZIP"
else
  echo "(zip not available — skipping source.zip; the source/ directory is ready as-is)"
fi
