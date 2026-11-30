# Job Application Tracker

A cross-browser (Chrome/Edge/Firefox) extension to track job applications across LinkedIn, Indeed, Glassdoor, and more. Built with Manifest V3, React 18, TypeScript, and Vite.

## Features

- 📋 **Kanban Board** - Visual status tracking (Wishlist → Applied → Screening → Interviewing → Offer → Rejected → Withdrawn → Ghosted). All boards render in one horizontal row with x-axis scroll.
- 🔍 **Auto-detect** - Extract job data from LinkedIn, Indeed, Glassdoor, Wellfound, Lever, Greenhouse, Workday (gated by the Auto-detect setting).
- 📝 **Rich Details** - Notes, contacts, salary, per-job currency, follow-up dates, tags, documents, interviews, timeline, checklist
- 🔔 **Smart Reminders** - Follow-up and interview notifications with snooze (gated by the Notifications setting)
- 📊 **Statistics** - Response rates, interview rates, offer rates
- 💾 **Export/Import** - CSV and JSON for backup/portability
- 🔒 **Local-first** - All data stored locally in your browser (no cloud required)
- ⌨️ **Keyboard Shortcut** - Alt+J to open popup
- 🎨 **Modern UI** - Clean, accessible design with light/dark/system theme, compact view, fixed sidebar dashboard, and legible SVG icons (lucide-react)
- 📱 **Job detail overlay** - Clicking any job opens a side panel on top of the board without compressing board contents
- 👋 **Welcome page** - Guided onboarding page shown on first install, walking through how to add jobs, use the dashboard, and set reminders

## Quick Start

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

# Production build for Chrome/Edge
npm run build

# Production build for Firefox
npm run build:firefox
```

### Installation

#### Chrome / Edge (Chromium)
1. Open `chrome://extensions/` (or `edge://extensions/`)
2. Enable "Developer mode" (top right)
3. Click "Load unpacked"
4. Select the `dist/chrome` folder

#### Firefox
1. Open `about:debugging#/runtime/this-firefox`
2. Click "Load Temporary Add-on"
3. Select `dist/firefox/manifest.json`

## Welcome Page

When you install Job Application Tracker for the first time, a welcome page opens automatically in a new tab. It walks you through:

- **Adding jobs** — manually, via right-click on any job posting, or with Alt+J
- **Using the dashboard** — Kanban board, table view, filters, and settings
- **Setting reminders** — follow-up dates with browser notifications
- **Keyboard shortcuts** — Alt+J to open the popup, right-click to save
- **Privacy** — all data stays local in your browser; no accounts, no tracking

You can always reopen the dashboard from the extension icon → "Options" or via the welcome page's "Open Dashboard" button.

## Project Structure

```
src/
├── background/          # Service worker (alarms, context menus, notifications)
├── content/             # Content scripts (job site auto-detection + floating pill)
├── options/             # Full dashboard page (React) — board, table, settings, job detail overlay
├── popup/               # Toolbar popup (React)
└── shared/
    ├── storage/         # Chrome storage abstraction (jobStorage, settingsStorage, reminderStorage, DEFAULT_SETTINGS)
    ├── types/           # TypeScript types
    ├── utils/           # Utility functions (dates, validation, CSV/JSON, id generation)
    ├── components.css   # Shared component primitives
    ├── design-tokens.css# CSS design tokens
    └── icons/           # lucide-react icon barrel (SVG replacements for unicode)
tests/
└── shared/              # Unit tests for utils and storage layer
public/
├── manifest.json        # Chrome/Edge Manifest V3
└── manifest.firefox.json# Firefox Manifest V2
assets/icons/            # Extension PNG icons (16, 32, 48, 96, 128)
```

## Supported Job Sites

| Site | Auto-detect | Notes |
|------|-------------|-------|
| LinkedIn | ✅ | Full extraction |
| Indeed | ✅ | Full extraction |
| Glassdoor | ✅ | Full extraction |
| Wellfound | ✅ | Full extraction |
| Lever | ✅ | Full extraction |
| Greenhouse | ✅ | Full extraction |
| Workday | ✅ | Generic extraction |
| Company sites | ✅ | Basic (title + URL) |

## Usage

### Adding Applications
1. **Manual**: Click extension icon → "Add Application"
2. **Auto-detect**: Visit a job posting → right-click → "Save to Job Tracker" (or use the floating pill)
3. **Quick save**: Alt+J → Fill form → Save

### Managing Applications
- **Popup**: Quick view, status changes, open job links
- **Dashboard** (right-click extension → Options): Full Kanban board, table view, filters, search, bulk actions, settings
- **Job detail**: Click any job to open a side-panel overlay on top of the board — board contents are not compressed

### Data Management
- **Export**: Dashboard → Export/Import → Choose JSON or CSV
- **Import**: Same dialog → Select file → Import
- **Backup**: All data in `chrome.storage.local` (syncs across Chrome profiles if browser sync is on)

### Reminders & Notifications

- **Follow-up notifications**: Set a follow-up date-time when adding or editing a job. A browser notification fires at the due time with the title `Follow up: {position} at {company}`. Action buttons let you Mark Done, Snooze 1 day, or Snooze 3 days.
- **Interview notifications**: Set an interview date-time when adding or editing an interview. A browser notification fires at the interview time with the title `Interview: {position} at {company}`. Action buttons let you Mark Done, Snooze 1 hour, or Snooze 3 hours.
- **Add Interview notifications**: When adding a new interview to a job in the dashboard, a reminder is automatically created for the interview date-time.
- Snoozing updates the date-time and reschedules the notification automatically.
- Notifications are suppressed when "Browser notifications" is Off in Settings.
- The dashboard → Notifications page lists all notification triggers (reminders, follow-up dates, interview dates) grouped by company.


## Settings

Access via dashboard → Settings (gear icon). Each setting is a boolean rendered as two small On/Off buttons:

| Setting | Default | Behavior |
|---------|---------|----------|
| Auto-detect job postings | On | Enables/disables job-site detection and prefill |
| Default follow-up reminder | 7 days | Default days added to new follow-up reminders |
| Theme | System | Light / Dark / System |
| Compact view | Off | Tightens dashboard spacing |
| Browser notifications | On | Enables/disables reminder notifications |

### Currency
Currency is **per-job**, not a global setting. Each job can have its own currency (USD, EUR, GBP, etc.) set in the add-job and edit forms.

## Data Privacy

- **No external servers** — All data stays in your browser
- **No tracking** — No analytics, no telemetry, no advertising
- **Sync optional** — Uses Chrome's built-in sync (encrypted) if you're signed in
- **Open source** — Audit the code yourself

See [`privacy.md`](./privacy.md) for the full privacy policy (also published to the Chrome Web Store and Firefox Add-ons store listings via a public gist).

## Building for Production

```bash
# Chrome/Edge (Manifest V3)
npm run build
# Output: dist/chrome/

# Firefox Add-on (Manifest V2)
npm run build:firefox
# Output: dist/firefox/
```

### Creating Store Packages (ZIPs)

```bash
# Chrome Web Store
cd dist/chrome && zip -r ../job-tracker-chrome.zip .

# Firefox Add-ons
cd dist/firefox && zip -r ../job-tracker-firefox.zip .
```

These ZIPs are what you upload to the Chrome Web Store and Firefox Add-ons. The CI/CD pipeline (`release.yml`) automatically builds, versions, tags, and attaches these ZIPs as GitHub Release assets on every merge to `main`.

## Icons

The extension uses SVG icons from **lucide-react** (replacing tiny unicode characters) for legibility and shadcn/ui consistency. Shared icons are re-exported from `src/shared/icons/index.ts`.

PNG icons are still required in `assets/icons/` for the extension itself:
- `icon16.png` (16×16)
- `icon32.png` (32×32)
- `icon48.png` (48×48)
- `icon128.png` (128×128)

Generate from `assets/icons/icon16.svg` using an icon generator or the included scripts.

## Tech Stack

- **Manifest V3** - Modern extension API
- **React 18** - UI components
- **TypeScript** - Type safety (strict mode)
- **Vite** - Fast build tool
- **Tailwind CSS** - Utility-first styling (via CSS variables/design tokens)
- **lucide-react** - SVG icons
- **date-fns** - Date formatting
- **uuid** - Unique IDs
- **Vitest** - Unit testing
- **ESLint** - Linting

## Browser Compatibility

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 88+ | ✅ Full support (MV3) |
| Edge | 88+ | ✅ Full support (MV3) |
| Firefox | 109+ | ✅ Full support (MV2 manifest) |
| Safari | 15.4+ | ⚠️ Requires conversion |

## CI / Release Pipeline

- **Pull requests to `dev` or `main`**: run lint, typecheck, tests, and both production builds (`ci.yml`)
- **Merge to `main`**: validate, build, bump patch version, create git tag, and attach Chrome + Firefox ZIPs as a GitHub Release (`release.yml`)
- **`privacy.md` changes merged to `main`**: update the public gist used by the extension stores (`gist.yml`)

## Contributing

1. Fork the repository
2. Create a feature branch from `dev`
3. Make changes
4. Run `npm run ci:validate` (lint + typecheck + tests)
5. Submit a PR to `dev`

## License

MIT License - see [LICENSE](./LICENSE) file for details.

## Troubleshooting

### Extension not detecting job sites
- Ensure "Auto-detect job postings" is enabled in Settings
- Refresh the job page after enabling
- Check browser console for errors (F12 → Console)

### Notifications not showing
- Enable "Browser notifications" in Settings
- Check browser notification permissions for the extension
- Ensure "Do Not Disturb" / "Focus Assist" is off

### Data not syncing across devices
- Chrome sync must be enabled in browser settings
- Extension data syncs with Chrome profile sync
- Firefox doesn't sync extension storage by default

### Build errors
- Clear `node_modules` and reinstall: `rm -rf node_modules package-lock.json && npm install`
- Ensure Node.js 18+ is installed
