/* ==========================================================================
   Job Tracker — Background Service Worker (Manifest V3)
   - Handles OPEN_OPTIONS_DASHBOARD messages from the content script pill
   - Registers right-click context menus to save pages & highlighted snippets
   - Syncs the toolbar badge count with active roles in chrome.storage.local
   - Manages periodic follow-up reminder checks via chrome.alarms
   Uses shared type system (src/shared/types) as single source of truth
   ========================================================================== */

import type { JobApplication } from "@shared/types";
import type { Reminder } from "@shared/storage";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "ref",
  "source",
  "fbclid",
  "gclid",
  "trk",
  "currentjobid",
]);

const MENU_SAVE_PAGE = "jt-save-page";
const MENU_SAVE_SNIPPET = "jt-save-snippet";
const ALARM_REMINDER_CHECK = "jt-reminder-check";

/* ==========================================================================
   1. URL & Storage Helpers (Consistent with Popup, Content & Options)
   ========================================================================== */
function normalizeJobUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return parsed.toString().toLowerCase();
  } catch {
    return rawUrl.trim().replace(/\/+$/, "").toLowerCase();
  }
}

function formatTodayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

async function getStoredJobs(): Promise<{
  storageKey: string;
  jobs: JobApplication[];
}> {
  const all = await chrome.storage.local.get(null);
  const detectedKey = "jobApplications";
  const rawJobs = Array.isArray(all[detectedKey]) ? all[detectedKey] : [];
  const jobs: JobApplication[] = rawJobs as JobApplication[];
  return { storageKey: detectedKey, jobs };
}

/* ==========================================================================
   2. Toolbar Badge Counter (Shows Active Tracked Roles)
   ========================================================================== */
async function refreshActionBadge(): Promise<void> {
  try {
    const { jobs } = await getStoredJobs();
    const activeCount = jobs.filter((job) => job.status !== "rejected").length;

    await chrome.action.setBadgeBackgroundColor({ color: "#232B32" });
    await chrome.action.setBadgeTextColor({ color: "#10B981" });
    await chrome.action.setBadgeText({
      text: activeCount > 0 ? String(activeCount) : "",
    });
  } catch (err) {
    console.error("[JobTracker Background] Failed to update badge:", err);
  }
}

async function flashSavedBadge(): Promise<void> {
  try {
    await chrome.action.setBadgeBackgroundColor({ color: "#10B981" });
    await chrome.action.setBadgeTextColor({ color: "#FFFFFF" });
    await chrome.action.setBadgeText({ text: "✓" });
    setTimeout(() => {
      void refreshActionBadge();
    }, 1800);
  } catch {
    // Ignore badge transient errors
  }
}

/* ==========================================================================
   3. Open or Focus Full-Page Options Dashboard (?jobId=...)
   ========================================================================== */
async function openOptionsDashboard(jobId?: string): Promise<void> {
  const baseUrl = chrome.runtime.getURL("src/options/index.html");
  const targetUrl = jobId
    ? `${baseUrl}?jobId=${encodeURIComponent(jobId)}`
    : baseUrl;

  const existingTabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (existingTabs.length > 0 && typeof existingTabs[0].id === "number") {
    const tab = existingTabs[0];
    const tabId = tab.id;
    if (tabId !== undefined) {
      await chrome.tabs.update(tabId, { active: true, url: targetUrl });
    }
    if (typeof tab.windowId === "number") {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    return;
  }

  await chrome.tabs.create({ url: targetUrl });
}

/* ==========================================================================
   4. Context Menu Save Handler (Page or Highlighted Snippet)
   ========================================================================== */
async function handleContextMenuSave(
  info: chrome.contextMenus.OnClickData,
  tab?: chrome.tabs.Tab,
): Promise<void> {
  const pageUrl = info.linkUrl || info.pageUrl || tab?.url;
  if (
    !pageUrl ||
    (!pageUrl.startsWith("http://") && !pageUrl.startsWith("https://"))
  ) {
    return;
  }
  const targetUrl = pageUrl as string;

  const snippetText = info.selectionText
    ?.replace(/\s+/g, " ")
    .trim()
    .slice(0, 420);
  const { storageKey, jobs } = await getStoredJobs();
  const normalizedTarget = normalizeJobUrl(targetUrl);
  const existingIndex = jobs.findIndex(
    (j) => j.url && normalizeJobUrl(j.url) === normalizedTarget,
  );
  const today = formatTodayISO();

  // If the URL is already tracked, attach any highlighted snippet and update timestamp
  if (existingIndex !== -1) {
    const updatedJobs = [...jobs];
    const existing = updatedJobs[existingIndex];
    updatedJobs[existingIndex] = {
      ...existing,
      snippet: snippetText || existing.snippet,
      updatedDate: today,
      timeline: snippetText
        ? [
            {
              id: `tl-${Date.now()}`,
              label: "Clipped job spec snippet",
              date: today,
            },
            ...(existing.timeline || []),
          ]
        : existing.timeline,
    };

    await chrome.storage.local.set({ [storageKey]: updatedJobs });
    await flashSavedBadge();
    return;
  }

  // Otherwise extract structured metadata from the tab's content script if available
  let title = tab?.title || "Saved Role";
  let company = "";
  let salary: string | undefined;

  if (typeof tab?.id === "number") {
    try {
      const extracted = await chrome.tabs.sendMessage(tab.id, {
        type: "EXTRACT_JOB_DATA",
      });
      if (extracted?.title) title = extracted.title;
      if (extracted?.company) company = extracted.company;
      if (extracted?.salary) salary = extracted.salary;
    } catch {
      // Content script not injected on this page; derive fallback from tab title/URL
    }
  }

  if (!company) {
    try {
      const host = new URL(targetUrl).hostname.replace(/^www\./, "");
      const root = host.split(".")[0] || "Company";
      company = root.charAt(0).toUpperCase() + root.slice(1);
    } catch {
      company = "Unknown Company";
    }
  }

  const newJob: JobApplication = {
    id: `job-${Date.now()}`,
    company: company.trim(),
    position: title.trim(),
    url: targetUrl,
    salaryRange: salary,
    status: "wishlist",
    appliedDate: today,
    updatedDate: today,
    notes: snippetText
      ? "Saved via right-click snippet capture."
      : "Saved via right-click menu.",
    snippet: snippetText || undefined,
    checklist: [
      {
        id: `chk-${Date.now()}-1`,
        text: "Tailor resume & submit application",
        done: false,
      },
    ],
    timeline: [
      {
        id: `tl-${Date.now()}-1`,
        label: "Saved via context menu",
        date: today,
      },
    ],
  };

  await chrome.storage.local.set({ [storageKey]: [newJob, ...jobs] });
  await flashSavedBadge();
}

/* ==========================================================================
   5. Lifecycle Listeners (Install, Startup, Alarms, Messages, Storage)
   ========================================================================== */
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_SAVE_PAGE,
      title: "Save to Job Tracker",
      contexts: ["page", "link"],
      documentUrlPatterns: ["http://*/*", "https://*/*"],
    });

    chrome.contextMenus.create({
      id: MENU_SAVE_SNIPPET,
      title: 'Save "%s" as Job Tracker Snippet',
      contexts: ["selection"],
      documentUrlPatterns: ["http://*/*", "https://*/*"],
    });
  });

  chrome.alarms.create(ALARM_REMINDER_CHECK, {
    delayInMinutes: 1,
    periodInMinutes: 60,
  });

  void refreshActionBadge();
});

chrome.runtime.onStartup.addListener(() => {
  void refreshActionBadge();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (
    info.menuItemId === MENU_SAVE_PAGE ||
    info.menuItemId === MENU_SAVE_SNIPPET
  ) {
    void handleContextMenuSave(info, tab);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_REMINDER_CHECK) return;
  const data = await chrome.storage.local.get("reminders");
  const rawReminders = Array.isArray(data.reminders) ? data.reminders : [];
  // Reminders are now in the correct Reminder shape
  const reminders: Reminder[] = rawReminders as Reminder[];
  const openCount = reminders.filter((r) => !r.dismissed).length;
  if (openCount > 0) {
    await chrome.action.setTitle({
      title: `Job Tracker — ${openCount} open follow-up ${openCount === 1 ? "task" : "tasks"}`,
    });
  } else {
    await chrome.action.setTitle({ title: "Job Tracker" });
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  const hasJobChange = changes.jobApplications;
  if (hasJobChange) {
    void refreshActionBadge();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;

  if (message.type === "OPEN_OPTIONS_DASHBOARD") {
    openOptionsDashboard(
      typeof message.jobId === "string" ? message.jobId : undefined,
    )
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
});
