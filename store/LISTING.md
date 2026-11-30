# Store listing copy

Copy and paste this into each store the first time you submit. Images are in [`images/`](images/)
(regenerate with `store/render.sh`).

**Privacy policy URL (all stores):** https://gist.github.com/Deityhub/f6d804e5461730f5229e0762cb9e14b1
It's a public copy of [`../privacy.md`](../privacy.md), updated automatically when `privacy.md` changes on `main`.

**Publisher:** Chizob Jude Ojini (Deityhub) — contact@deityhub.com

---

## Shared text

**Name:** Job Application Tracker

**Short description** (Chrome summary ≤132 chars, also used by Edge):

> Track your job applications across major job boards and company sites. Never lose track of where you've applied.

**Full description:**

```md
Job Application Tracker lets you save, organize, and follow up on every job you apply to — all from your browser toolbar.

Apply to a dozen roles and it's easy to forget which company said what, when you last followed up, or where you left off. JobTracker fixes that with one click.

SAVE JOBS IN SECONDS
• Right-click on any job posting and choose "Save to Job Tracker".
• Job Application Tracker extracts the company, role, salary, location, and source automatically when available and you fill in the rest if you prefer.
• A floating pill appears on job pages so you can save without leaving the tab. This is only for supported popular platforms.

KEYBOARD SHORTCUTS
• Alt+J (Mac: ⌥J / Windows & Linux: Alt+J) — Open the extension popup from any page.
• Cmd+K (Mac) / Ctrl+K (Windows & Linux) — Focus the search bar in the dashboard to instantly find applications by company, role, or notes.

VISUAL KANBAN BOARD OR TABLE LISTING
• Every saved application lands on a Kanban board: Wishlist → Applied → Screening → Interviewing → Offer → Rejected → Withdrawn → Ghosted.
• Drag applications between stages (or use the popup) to keep your pipeline up to date.
• All boards render in one horizontal row — scroll to see them all at once.
• All your job listing can also be viewed on the table.

SET REMINDERS, NEVER GHOST A RECRUITER
• Set a follow-up date when you save or edit any application.
• Get a browser notification at 9 AM on the day it's due.
• Snooze or mark done from the notification. Default reminder window is 7 days (configurable in Settings).

RICH DETAILS PER JOB
• Notes, contacts, salary, per-job currency (USD, EUR, GBP, and more — each job can have its own), follow-up dates, tags, documents, interviews, timeline, and checklist items.
• Export everything to JSON or CSV for backup or to move to another tool.

LOCAL-FIRST, PRIVATE BY DESIGN
• No account, no analytics, no servers.
• Everything stays in your browser (chrome.storage.local).
• Optional Chrome sync across your signed-in devices.
```

**Search terms / keywords** (Edge allows up to 7, Safari is a 100-char comma list):

> job tracker, job application, application tracker, career tracker, job search organizer, follow-up reminder, kanban

**Category:**

| Store | Category |
|---|---|
| Chrome Web Store | Productivity |
| Edge Add-ons | Productivity |
| Firefox Add-ons | Productivity |
| Mac App Store | Business |

**Language:** English

---

## Chrome Web Store: Privacy practices tab

**Single purpose description:**

> Job Application Tracker lets users save and organize job applications they find while browsing, and reminds them to follow up. All data is stored locally in the browser.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves job applications, settings, and reminders so they persist between browser sessions. Stored locally with chrome.storage.local; nothing is synced or sent anywhere unless the user enables Chrome profile sync. |
| `alarms` | Schedules follow-up reminder alarms so notifications fire at the right time, even when the extension is not open. |
| `notifications` | Shows local browser notifications when a follow-up reminder is due. The user can disable these in Settings at any time. |
| `contextMenus` | Adds "Save to Job Tracker" and "Save selection as Job Tracker Snippet" to the right-click menu, so the user can save jobs without opening the popup. |
| `scripting` / `activeTab` | Injects the floating save pill on job pages so users can capture applications in context. Only runs when the user invokes it. |
| Host permissions (job sites) | Reads publicly visible job details (title, company, salary, location) from supported job boards so the capture form can be prefilled. The extension only accesses job sites the user visits; it does not read browsing history or other tabs. |

**Remote code:** No, I am not using remote code. (All JavaScript is included in the package.)

**Data usage:** tick none of the data types. Job Application Tracker does not collect or transmit any user data.

Certify all three statements:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://gist.github.com/Deityhub/f6d804e5461730f5229e0762cb9e14b1

---

## Firefox Add-ons (AMO)

**Summary** (≤250 chars):

> Track your job applications across major job boards and company sites. Save with one click, track on a Kanban board, and get follow-up reminders. Everything stays in your browser.

**Description:** use the full description above.

**Data collection:** the package already declares "no data collected" (`data_collection_permissions: none`).

**License:** pick one in the form (for example MIT).

**Notes to reviewer:**

> No build step and no minified code: the submitted files are the source. To test: install the extension, open any job posting, right-click → "Save to Job Tracker", then open the dashboard from the toolbar icon. The saved job appears on the Kanban board. Turn auto-detect off in Settings if desired.

**Support site / email:** `contact@deityhub.com` (or https://www.buymeacoffee.com/deityhub as the support site)

---

## Microsoft Edge Add-ons

Same text as Chrome. Extra fields:

- **Store logo (300×300):** `images/logo-300.png`
- **Small promotional tile (440×280):** `images/promo-small-440x280.png`
- **Screenshots (1280×800):** `images/screenshot-*.png`
- **Privacy policy:** required because of the host permissions; use https://gist.github.com/Deityhub/f6d804e5461730f5229e0762cb9e14b1
- **Notes for certification:** same as the Firefox reviewer notes above.

---

## Mac App Store (Safari)

| Field | Text |
|---|---|
| Subtitle (≤30) | Track your job applications |
| Promotional text (≤170) | Save jobs with one click, track them on a Kanban board, and get follow-up reminders. Everything stays in your browser. |
| Keywords (≤100) | job,tracker,application,career,recruiting,followup,reminder,kanban,organizer |
| Description | the full description above, plus a first line: "After installing, enable JobTracker in Safari > Settings > Extensions." |
| App privacy | Data Not Collected |
| Screenshots | `images/screenshot-*.png` (1280×800 is an accepted Mac size) |

---

## Images in this folder

| File | Size | Used by |
|---|---|---|
| `images/screenshot-1.png` | 1280×800 | All stores: saving a job from a posting |
| `images/screenshot-2.png` | 1280×800 | All stores: Kanban board dashboard |
| `images/screenshot-3.png` | 1280×800 | All stores: viewing a job in the detail overlay |
| `images/screenshot-4.png` | 1280×800 | All stores: updating a job in edit mode |
| `images/promo-small-440x280.png` | 440×280 | Chrome small promo tile (required), Edge |
| `images/logo-300.png` | 300×300 | Edge store logo |
| `../assets/icons/icon-128.png` | 128×128 | Chrome / Firefox store icon (taken from the package) |
