# Job Application Tracker

A cross-browser (Chrome/Edge/Firefox) extension to track job applications across job sites. Built with Manifest V3, React 18, TypeScript, and Vite. All data is stored locally in your browser — no cloud, no tracking.

## Store Availability

| Browser | Store | Status |
|---------|-------|--------|
| Chrome | [Chrome Web Store](https://chromewebstore.google.com/detail/job-application-tracker/dafcikknpbfbdjkmlbjhmbnodbmfnmlf) | Published |
| Edge | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/job-application-tracker/mmiflohocaiibjbfloejbcbfkamaifpa) | Published |
| Firefox | [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/job-application-trackerdeityhu/) | Published |

## Features

- **Kanban board** — 8-stage pipeline (Wishlist → Applied → Screening → Interviewing → Offer → Rejected → Withdrawn → Ghosted)
- **Auto-detect** — Extract job data from LinkedIn, Indeed, Glassdoor, Wellfound, Lever, Greenhouse, Workday
- **Rich job details** — Notes, contacts, salary, per-job currency, follow-up dates, tags, documents, interviews, timeline, checklist
- **Smart reminders** — Follow-up and interview notifications, plus an advance alert before each interview (configurable lead time, default 30 minutes)
- **Export/Import** — CSV and JSON for backup/portability
- **Local-first** — All data stored in `chrome.storage.local` (no cloud required)
- **Popup job search** — Find any tracked job from the popup and edit it inline
- **Keyboard shortcut** — Alt+J to open the popup
- **Dark mode** — Light / Dark / System theme support

## Setup & Installation

### Development

```bash
# Install dependencies
npm install

# Lint, typecheck, and tests (CI validation)
npm run ci:validate

# Lint only
npm run lint

# Typecheck only
npm run typecheck

# Tests only
npm run test

# Development build with watch mode
npm run dev
```

### Production build

```bash
# Chrome/Edge (Manifest V3) → dist/chrome/
npm run build

# Firefox Add-on (Manifest V2) → dist/firefox/
npm run build:firefox
```

### Load unpacked (sideload for testing)

**Chrome / Edge**
1. Run `npm run build` to produce `dist/chrome/`
2. Open `chrome://extensions/` (or `edge://extensions/`)
3. Enable "Developer mode"
4. Click "Load unpacked" and select `dist/chrome/`

**Firefox**
1. Run `npm run build:firefox` to produce `dist/firefox/`
2. Open `about:debugging#/runtime/this-firefox`
3. Click "Load Temporary Add-on"
4. Select `dist/firefox/manifest.json`

## Updating the Package in Stores

The release process uses two GitHub Actions workflows:

- `prepare-release.yml` — targets the `dev` branch and bumps the version (creates a version-bump PR to review/merge).
- `release.yml` — triggers on push to `main`, builds both extensions, creates a git tag, and attaches the Chrome + Firefox ZIPs as GitHub Release assets.


To manually create and upload store packages:

```bash
# Chrome Web Store ZIP
cd dist/chrome && zip -r ../job-tracker-chrome.zip .

# Firefox Add-ons ZIP (manifest.json must be at zip root)
cd dist/firefox && zip -r ../job-tracker-firefox.zip .
```

Upload the corresponding ZIP to each store's developer dashboard:
- Chrome Web Store: https://chromewebstore.google.com/detail/job-application-tracker/dafcikknpbfbdjkmlbjhmbnodbmfnmlf
- Edge Add-ons: https://microsoftedge.microsoft.com/addons/detail/job-application-tracker/mmiflohocaiibjbfloejbcbfkamaifpa
- Firefox Add-ons: https://addons.mozilla.org/en-US/firefox/addon/job-application-trackerdeityhu/

## Browser Compatibility

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 88+ | ✅ Manifest V3 |
| Edge | 88+ | ✅ Manifest V3 |
| Firefox | 109+ | ✅ Manifest V2 |

## Tech Stack

- **Manifest V3** — Modern extension API
- **React 18** — UI components
- **TypeScript** — Type safety (strict mode)
- **Vite** — Build tool
- **Tailwind CSS** — Utility-first styling (via CSS variables/design tokens)
- **lucide-react** — SVG icons
- **date-fns** — Date formatting
- **uuid** — Unique IDs
- **Vitest** — Unit testing
- **ESLint** — Linting

## License

MIT License - see [LICENSE](./LICENSE) file for details.
