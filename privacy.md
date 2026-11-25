# Privacy Policy — Job Application Tracker

**Effective date:** 25th November, 2026  
**Extension:** Job Application Tracker  
**Publisher:** Chizob Jude Ojini (Deityhub)

## 1. Introduction

Job Application Tracker ("the extension", "we", "us", "our") is a browser extension for Chrome, Edge, and Firefox that helps you track your job applications. This privacy policy explains what information we collect, how we use it, and your choices.

## 2. Local-first — your data stays on your device

The extension is **local-first**. All application data — companies, positions, statuses, salaries, notes, reminders, documents, and settings — is stored **only** in your browser's local storage (`chrome.storage.local` / `browser.storage.local`).

- **No data is transmitted to any external server.**
- **No account is required.**
- **No cloud sync is performed by this extension.**
- The extension does not phone home, does not telemetry, and does not phone any analytics endpoint.

If you use Chrome's signed-in sync, your browser may sync extension storage across your signed-in devices using Google's own sync infrastructure. That sync is handled by your browser, not by this extension, and is subject to your browser's own privacy terms.

## 3. Information we collect

The extension does not collect personal data on your behalf. The only data processed is:

- **Job application data** you enter manually or save from job pages (company, position, status, salary, notes, URLs, dates, reminders, documents, tags).
- **Extension settings** you choose (theme, auto-detect, notifications, compact view, default reminder days).
- **Reminder data** used to fire local browser notifications at the time you specify.

This data never leaves your browser unless **you** choose to export it (JSON or CSV) from the dashboard and share that file yourself.

## 4. Permissions and why we need them

The extension requests the following permissions, each scoped to its function:

| Permission | Purpose |
|---|---|
| `storage` | Save and load your job data and settings locally. |
| `alarms` | Schedule follow-up reminder alarms. |
| `notifications` | Show local browser notifications for due reminders. |
| `contextMenus` | Add a "Save to Job Tracker" right-click menu item on job pages. |
| `scripting` / `activeTab` | Inject the capture pill on job pages so you can save jobs in context. |
| Host permissions (job sites) | Read job-posting details (title, company, salary, location) from supported job boards so the capture form can be prefilled. |

The extension only accesses job sites you visit. It does not read browsing history or other tabs.

## 5. Auto-detect and site detection

When enabled, the extension can detect that you are on a supported job page (LinkedIn, Indeed, Glassdoor, Wellfound, Lever, Greenhouse, Workday, etc.) and prefill a capture form with publicly visible job details. This detection runs **locally** in the content script. No page content is sent anywhere.

You can disable auto-detect at any time in Settings.

## 6. Data sharing and third parties

- **We do not sell, rent, or share your data with any third party.**
- **No third-party scripts, trackers, or analytics are embedded in the extension.**
- **No advertising is displayed.**

## 7. Data retention and deletion

Your data is retained locally in your browser until you:

- delete individual applications from the dashboard,
- clear all data via the dashboard reset option,
- uninstall the extension (browser-local storage is cleared on uninstall per browser policy), or
- export your data and import it elsewhere.

## 8. Children's privacy

The extension is not directed at children under 13 and does not knowingly collect personal data from children.

## 9. Changes to this policy

We may update this policy from time to time. The current version is maintained in the project repository and published to the extension stores as required.

## 10. Contact

Questions about this privacy policy or the extension can be directed to the repository maintainer via contact@deityhub.com

---
