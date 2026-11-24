# Job Application Tracker

A cross-browser (Chrome/Edge/Firefox) extension to track job applications across LinkedIn, Indeed, Glassdoor, and more. Built with Manifest V3, React, and TypeScript.

## Features

- 📋 **Kanban Board** - Visual status tracking (Wishlist → Applied → Screening → Interviewing → Offer)
- 🔍 **Auto-detect** - Extract job data from LinkedIn, Indeed, Glassdoor, Wellfound, Lever, Greenhouse, Workday
- 📝 **Rich Details** - Notes, contacts, salary, follow-up dates, tags
- 🔔 **Smart Reminders** - Follow-up notifications with snooze
- 📊 **Statistics** - Response rates, interview rates, offer rates
- 💾 **Export/Import** - CSV and JSON for backup/portability
- 🔒 **Local-first** - All data stored locally in browser (no cloud required)
- ⌨️ **Keyboard Shortcut** - Alt+J to open popup
- 🎨 **Modern UI** - Clean, accessible design with dark mode support

## Quick Start

### Development

```bash
# Install dependencies
npm install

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

## Project Structure

```
src/
├── background/          # Service worker (alarms, context menus, notifications)
├── content/             # Content scripts (job site auto-detection)
├── options/             # Full dashboard page (React)
├── popup/               # Toolbar popup (React)
└── shared/
    ├── storage/         # Chrome storage abstraction
    ├── types/           # TypeScript types
    └── utils/           # Utility functions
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
2. **Auto-detect**: Visit job posting → Right-click → "Save this job posting"
3. **Quick save**: Alt+J → Fill form → Save

### Managing Applications
- **Popup**: Quick view, status changes, open job links
- **Dashboard** (right-click extension → Options): Full Kanban board, filters, search, bulk actions

### Data Management
- **Export**: Dashboard → Export/Import → Choose JSON or CSV
- **Import**: Same dialog → Select file → Import
- **Backup**: All data in `chrome.storage.local` (syncs across Chrome profiles)

### Reminders
- Set follow-up date when adding/editing
- Browser notifications at 9 AM on due date
- Snooze or mark done from notification

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Alt+J` | Open popup |
| Right-click page | Context menu: "Save this job posting" |
| Right-click selection | Context menu: "Save selection as note" |

## Settings

Access via dashboard → Settings (gear icon):
- Auto-detect job postings (on/off)
- Default follow-up reminder (3/7/14/30 days)
- Theme (Light/Dark/System)
- Compact view
- Browser notifications
- Default currency

## Data Privacy

- **No external servers** - All data stays in your browser
- **No tracking** - No analytics, no telemetry
- **Sync optional** - Uses Chrome's built-in sync (encrypted)
- **Open source** - Audit the code yourself

## Building for Production

```bash
# Chrome/Edge
npm run build
# Output: dist/chrome/

# Firefox
npm run build:firefox
# Output: dist/firefox/
```

### Creating Store Packages

```bash
# Chrome Web Store
cd dist/chrome && zip -r ../job-tracker-chrome.zip .

# Firefox Add-ons
cd dist/firefox && zip -r ../job-tracker-firefox.zip .
```

## Icons

The extension requires PNG icons in `assets/icons/`:
- `icon16.png` (16×16)
- `icon32.png` (32×32)
- `icon48.png` (48×48)
- `icon128.png` (128×128)

Generate from `assets/icons/icon16.svg` using:
- [RealFaviconGenerator](https://realfavicongenerator.net/)
- [Iconvert](https://iconverticons.com/online/)
- Or run: `npx @vicons/utils generate-icon assets/icons/icon16.svg --sizes 16,32,48,128 --output assets/icons`

## Tech Stack

- **Manifest V3** - Modern extension API
- **React 18** - UI components
- **TypeScript** - Type safety
- **Vite** - Fast build tool
- **Tailwind CSS** - Utility-first styling (via CSS variables)
- **date-fns** - Date formatting
- **uuid** - Unique IDs

## Browser Compatibility

| Browser | Version | Status |
|---------|---------|--------|
| Chrome | 88+ | ✅ Full support |
| Edge | 88+ | ✅ Full support |
| Firefox | 109+ | ✅ Full support (MV2 manifest) |
| Safari | 15.4+ | ⚠️ Requires conversion |

## Contributing

1. Fork the repository
2. Create feature branch
3. Make changes
4. Run `npm run lint` and `npm run typecheck`
5. Submit PR

## License

MIT License - see LICENSE file for details.

## Troubleshooting

### Extension not detecting job sites
- Ensure "Auto-detect job postings" is enabled in Settings
- Refresh the job page after enabling
- Check browser console for errors (F12 → Console)

### Notifications not showing
- Enable "Show notifications" in Settings
- Check browser notification permissions for the extension
- Ensure "Do Not Disturb" / "Focus Assist" is off

### Data not syncing across devices
- Chrome sync must be enabled in browser settings
- Extension data syncs with Chrome profile sync
- Firefox doesn't sync extension storage by default

### Build errors
- Clear `node_modules` and reinstall: `rm -rf node_modules package-lock.json && npm install`
- Ensure Node.js 18+ is installed

## Roadmap

- [ ] Drag-and-drop in Kanban board
- [ ] Custom statuses
- [ ] Interview scheduling calendar view
- [ ] Resume/cover letter attachment
- [ ] Email integration (Gmail/Outlook)
- [ ] Cloud sync (optional, self-hosted)
- [ ] Mobile companion app