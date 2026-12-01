/* ==========================================================================
   Job Tracker — Background Service Worker (Manifest V3)
   - Handles OPEN_OPTIONS_DASHBOARD messages from the content script pill
   - Registers right-click context menus to save pages & highlighted snippets
   - Syncs the toolbar badge count with active roles in chrome.storage.local
   - Schedules per-reminder alarms for on-time browser notifications
   Uses shared type system (src/shared/types) as single source of truth
   ========================================================================== */

import type { JobApplication } from "@shared/types";
import type { Reminder } from "@shared/storage";

// Firefox detection for notifications API differences
const IS_FIREFOX = typeof navigator !== "undefined" &&
  navigator.userAgent.toLowerCase().includes("firefox");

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
const ALARM_REMINDER_PREFIX = "reminder-";
const ALARM_FOLLOWUP_PREFIX = "followup-";
const ALARM_INTERVIEW_PREFIX = "interview-";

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
  return new Date().toISOString();
}

async function getStoredJobs(): Promise<{
  storageKey: string;
  jobs: JobApplication[];
}> {
  const all = (await chrome.storage.local.get(null)) ?? {};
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
            ...(existing.timeline || []),
            {
              id: `tl-${Date.now()}`,
              label: "Clipped job spec snippet",
              date: today,
            },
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

  const newJobId = `job-${Date.now()}`;
  const newJob: JobApplication = {
    id: newJobId,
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
        jobId: newJobId,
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
   Per-Reminder Alarm Scheduling
   ========================================================================== */

/** Minutes from now until a reminder is due. Negative means already due. */
function minutesUntil(reminder: Reminder): number {
  const due = new Date(reminder.date).getTime();
  if (Number.isNaN(due)) return -1;
  return (due - Date.now()) / 1000 / 60;
}

function reminderAlarmName(reminderId: string): string {
  return `${ALARM_REMINDER_PREFIX}${reminderId}`;
}

/** Schedule a one-time alarm for a pending (not dismissed, future-due) reminder. */
async function scheduleReminderAlarm(reminder: Reminder): Promise<void> {
  if (reminder.dismissed) return;
  const mins = minutesUntil(reminder);
  if (mins <= 0) {
    // Already due: fire immediately via a 0-minute alarm
    await chrome.alarms.create(reminderAlarmName(reminder.id), {
      delayInMinutes: 0,
    });
    return;
  }
  await chrome.alarms.create(reminderAlarmName(reminder.id), {
    delayInMinutes: mins,
  });
}

/** Cancel any pending alarm for a reminder. */
async function cancelReminderAlarm(reminderId: string): Promise<void> {
  await chrome.alarms.clear(reminderAlarmName(reminderId));
}

/** Re-schedule all pending reminders from storage (called on install/startup). */
async function rescheduleAllReminders(): Promise<void> {
  const data = (await chrome.storage.local.get("reminders")) ?? {};
  const reminders: Reminder[] = Array.isArray(data.reminders)
    ? data.reminders
    : [];
  for (const reminder of reminders) {
    if (reminder.dismissed) {
      await cancelReminderAlarm(reminder.id);
    } else {
      await scheduleReminderAlarm(reminder);
    }
  }
}

/** Minutes from now until a job's follow-up date-time is due. */
function minutesUntilFollowup(job: JobApplication): number {
  if (!job.followUpDate) return -1;
  const due = new Date(job.followUpDate).getTime();
  if (Number.isNaN(due)) return -1;
  return (due - Date.now()) / 1000 / 60;
}

/** Minutes from now until a job's interview date-time is due. */
function minutesUntilInterview(job: JobApplication): number {
  if (!job.interviewDate) return -1;
  const due = new Date(job.interviewDate).getTime();
  if (Number.isNaN(due)) return -1;
  return (due - Date.now()) / 1000 / 60;
}

function followupAlarmName(jobId: string): string {
  return `${ALARM_FOLLOWUP_PREFIX}${jobId}`;
}

function interviewAlarmName(jobId: string): string {
  return `${ALARM_INTERVIEW_PREFIX}${jobId}`;
}

/** Schedule a one-time alarm for a job's follow-up date-time. */
async function scheduleFollowupAlarm(job: JobApplication): Promise<void> {
  if (!job.followUpDate) {
    await cancelFollowupAlarm(job.id);
    return;
  }
  const mins = minutesUntilFollowup(job);
  if (mins <= 0) {
    await chrome.alarms.create(followupAlarmName(job.id), {
      delayInMinutes: 0,
    });
  } else {
    await chrome.alarms.create(followupAlarmName(job.id), {
      delayInMinutes: mins,
    });
  }
}

/** Cancel any pending follow-up alarm for a job. */
async function cancelFollowupAlarm(jobId: string): Promise<void> {
  await chrome.alarms.clear(followupAlarmName(jobId));
}

/** Schedule a one-time alarm for a job's interview date-time. */
async function scheduleInterviewAlarm(job: JobApplication): Promise<void> {
  if (!job.interviewDate) {
    await cancelInterviewAlarm(job.id);
    return;
  }
  const mins = minutesUntilInterview(job);
  if (mins <= 0) {
    await chrome.alarms.create(interviewAlarmName(job.id), {
      delayInMinutes: 0,
    });
  } else {
    await chrome.alarms.create(interviewAlarmName(job.id), {
      delayInMinutes: mins,
    });
  }
}

/** Cancel any pending interview alarm for a job. */
async function cancelInterviewAlarm(jobId: string): Promise<void> {
  await chrome.alarms.clear(interviewAlarmName(jobId));
}

/** Re-schedule all job-based follow-up and interview alarms from storage. */
async function rescheduleJobAlarms(): Promise<void> {
  const { jobs } = await getStoredJobs();
  for (const job of jobs) {
    await scheduleFollowupAlarm(job);
    await scheduleInterviewAlarm(job);
  }
}

/** Update toolbar badge title with open reminder count. */
async function refreshReminderBadge(): Promise<void> {
  const data = (await chrome.storage.local.get("reminders")) ?? {};
  const reminders: Reminder[] = Array.isArray(data.reminders)
    ? data.reminders
    : [];
  const openCount = reminders.filter((r) => !r.dismissed).length;
  if (openCount > 0) {
    await chrome.action.setTitle({
      title: `Job Tracker — ${openCount} open reminder${openCount === 1 ? "" : "s"}`,
    });
  } else {
    await chrome.action.setTitle({ title: "Job Tracker" });
  }
}

/* ==========================================================================
   Welcome Page on Install
   ========================================================================== */
async function openWelcomePage(): Promise<void> {
  try {
    const welcomeUrl = chrome.runtime.getURL("src/welcome/index.html");
    await chrome.tabs.create({ url: welcomeUrl });
  } catch (err) {
    console.error("[JobTracker Background] Failed to open welcome page:", err);
  }
}

/* ==========================================================================
   5. Lifecycle Listeners (Install, Startup, Alarms, Messages, Storage)
   ========================================================================== */
chrome.runtime.onInstalled.addListener((details) => {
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

  void rescheduleAllReminders();
  void rescheduleJobAlarms();
  void refreshActionBadge();

  // Open welcome page on first install (not on updates)
  if (details.reason === "install") {
    void openWelcomePage();
  }
});

chrome.runtime.onStartup.addListener(() => {
  void rescheduleAllReminders();
  void rescheduleJobAlarms();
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

/* ==========================================================================
   Keyboard Shortcut: Open Popup (Alt+J)
   ========================================================================== */
chrome.commands.onCommand.addListener((command) => {
  if (command === "open-popup") {
    void chrome.action.openPopup();
  }
});

/** Alarm fires when a reminder, follow-up, or interview is due.
 *  Alarm name prefixes: "reminder-{id}", "followup-{jobId}", "interview-{jobId}".
 *
 *  Important: alarms must NOT auto-dismiss. The user must explicitly
 *  dismiss via the "Mark Done" notification button or by closing the
 *  notification. We only fire the notification here; dismissal is handled
 *  by onButtonClicked (Mark Done) and onClosed (user closed it).
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  const settings = (await chrome.storage.local.get("settings")) ?? {};
  if (settings.settings?.showNotifications === false) {
    return;
  }

  if (alarm.name.startsWith(ALARM_REMINDER_PREFIX)) {
    const reminderId = alarm.name.replace(ALARM_REMINDER_PREFIX, "");
    const data = (await chrome.storage.local.get("reminders")) ?? {};
    const reminders: Reminder[] = Array.isArray(data.reminders)
      ? data.reminders
      : [];
    const reminder = reminders.find((r) => r.id === reminderId);
    if (!reminder || reminder.dismissed) return;

    // Fire the notification only — do NOT auto-dismiss.
    await sendReminderNotification(reminder);
    return;
  }

  if (alarm.name.startsWith(ALARM_FOLLOWUP_PREFIX)) {
    const jobId = alarm.name.replace(ALARM_FOLLOWUP_PREFIX, "");
    const { jobs } = await getStoredJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (!job || !job.followUpDate) return;

    // Fire the notification only — do NOT auto-clear the date.
    await sendFollowupNotification(job);
    return;
  }

  if (alarm.name.startsWith(ALARM_INTERVIEW_PREFIX)) {
    const jobId = alarm.name.replace(ALARM_INTERVIEW_PREFIX, "");
    const { jobs } = await getStoredJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (!job || !job.interviewDate) return;

    // Fire the notification only — do NOT auto-clear the date.
    await sendInterviewNotification(job);
    return;
  }
});

// Open dashboard when a reminder notification is clicked
chrome.notifications.onClicked.addListener(async (notificationId) => {
  if (notificationId.startsWith("reminder-")) {
    const reminderId = notificationId.replace("reminder-", "");
    const data = (await chrome.storage.local.get("reminders")) ?? {};
    const reminders: Reminder[] = Array.isArray(data.reminders)
      ? data.reminders
      : [];
    const reminder = reminders.find((r) => r.id === reminderId);
    if (reminder?.jobId) {
      await openOptionsDashboard(reminder.jobId);
    }
    return;
  }

  if (notificationId.startsWith("followup-")) {
    const jobId = notificationId.replace("followup-", "");
    await openOptionsDashboard(jobId);
    return;
  }

  if (notificationId.startsWith("interview-")) {
    const jobId = notificationId.replace("interview-", "");
    await openOptionsDashboard(jobId);
    return;
  }
});

/* ==========================================================================
   Notification Button Click Handling (Mark Done)
   ========================================================================== */
chrome.notifications.onButtonClicked.addListener(
  async (notificationId, buttonIndex) => {
    const settings = (await chrome.storage.local.get("settings")) ?? {};
    if (settings.settings?.showNotifications === false) return;

    // Only handle buttonIndex 0 (Mark Done) - snooze buttons removed
    if (buttonIndex !== 0) return;

    if (notificationId.startsWith("followup-")) {
      const jobId = notificationId.replace("followup-", "");
      const { jobs } = await getStoredJobs();
      const job = jobs.find((j) => j.id === jobId);
      if (!job) return;

      // Mark done: clear follow-up date
      const updated = jobs.map((j) =>
        j.id === jobId ? { ...j, followUpDate: undefined } : j,
      );
      await chrome.storage.local.set({ jobApplications: updated });
      await cancelFollowupAlarm(jobId);
      await refreshActionBadge();
      return;
    }

    if (notificationId.startsWith("interview-")) {
      const jobId = notificationId.replace("interview-", "");
      const { jobs } = await getStoredJobs();
      const job = jobs.find((j) => j.id === jobId);
      if (!job) return;

      // Mark done: clear interview date
      const updated = jobs.map((j) =>
        j.id === jobId ? { ...j, interviewDate: undefined } : j,
      );
      await chrome.storage.local.set({ jobApplications: updated });
      await cancelInterviewAlarm(jobId);
      await refreshActionBadge();
      return;
    }

    if (notificationId.startsWith("reminder-")) {
      const reminderId = notificationId.replace("reminder-", "");
      const data = (await chrome.storage.local.get("reminders")) ?? {};
      const reminders: Reminder[] = Array.isArray(data.reminders)
        ? data.reminders
        : [];
      const reminder = reminders.find((r) => r.id === reminderId);
      if (!reminder) return;

      // Mark done: dismiss the reminder
      const updated = reminders.map((r) =>
        r.id === reminderId ? { ...r, dismissed: true } : r,
      );
      await chrome.storage.local.set({ reminders: updated });
      await cancelReminderAlarm(reminderId);
      await refreshReminderBadge();
      return;
    }
  }
);

/* ==========================================================================
   Notification Closed Handling (dismiss on user close)
   ========================================================================== */
chrome.notifications.onClosed.addListener(async (notificationId) => {
  // Reminder: dismiss when user closes the notification
  if (notificationId.startsWith("reminder-")) {
    const reminderId = notificationId.replace("reminder-", "");
    const data = (await chrome.storage.local.get("reminders")) ?? {};
    const reminders: Reminder[] = Array.isArray(data.reminders)
      ? data.reminders
      : [];
    const reminder = reminders.find((r) => r.id === reminderId);
    if (reminder && !reminder.dismissed) {
      const updated = reminders.map((r) =>
        r.id === reminderId ? { ...r, dismissed: true } : r,
      );
      await chrome.storage.local.set({ reminders: updated });
      await cancelReminderAlarm(reminderId);
      await refreshReminderBadge();
    }
    return;
  }

  // Follow-up: clear the date when user closes the notification
  if (notificationId.startsWith("followup-")) {
    const jobId = notificationId.replace("followup-", "");
    const { jobs } = await getStoredJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (job && job.followUpDate) {
      const updated = jobs.map((j) =>
        j.id === jobId ? { ...j, followUpDate: undefined } : j,
      );
      await chrome.storage.local.set({ jobApplications: updated });
      await cancelFollowupAlarm(jobId);
      await refreshActionBadge();
    }
    return;
  }

  // Interview: clear the date when user closes the notification
  if (notificationId.startsWith("interview-")) {
    const jobId = notificationId.replace("interview-", "");
    const { jobs } = await getStoredJobs();
    const job = jobs.find((j) => j.id === jobId);
    if (job && job.interviewDate) {
      const updated = jobs.map((j) =>
        j.id === jobId ? { ...j, interviewDate: undefined } : j,
      );
      await chrome.storage.local.set({ jobApplications: updated });
      await cancelInterviewAlarm(jobId);
      await refreshActionBadge();
    }
    return;
  }
});

/* ==========================================================================
   Reminder Notification Helper
   ========================================================================== */
async function sendReminderNotification(reminder: Reminder): Promise<void> {
  const settings = (await chrome.storage.local.get("settings")) ?? {};
  if (settings.settings?.showNotifications === false) {
    return;
  }

  const notificationId = `reminder-${reminder.id}`;
  try {
    const iconUrl = chrome.runtime.getURL("assets/icons/icon48.png");
    await chrome.notifications.create(notificationId, {
      type: "basic",
      iconUrl,
      title: "Job Tracker Reminder",
      message: reminder.message,
      priority: 2,
      ...(!IS_FIREFOX && {
        buttons: [{ title: "Mark Done" }],
      }),
    });
  } catch (err) {
    const lastError = chrome.runtime.lastError;
    console.error(
      `[JobTracker] Failed to create notification ${notificationId}:`,
      err,
      "| lastError:",
      lastError,
    );
  }
}

/** Send a follow-up notification for a job. */
async function sendFollowupNotification(job: JobApplication): Promise<void> {
  const settings = (await chrome.storage.local.get("settings")) ?? {};
  if (settings.settings?.showNotifications === false) {
    return;
  }

  const notificationId = `followup-${job.id}`;
  try {
    const iconUrl = chrome.runtime.getURL("assets/icons/icon48.png");
    await chrome.notifications.create(notificationId, {
      type: "basic",
      iconUrl,
      title: `Follow up: ${job.position} at ${job.company}`,
      message: "It's time to follow up on your application.",
      priority: 2,
      ...(!IS_FIREFOX && {
        buttons: [{ title: "Mark Done" }],
      }),
    });
  } catch (err) {
    const lastError = chrome.runtime.lastError;
    console.error(
      `[JobTracker] Failed to create notification ${notificationId}:`,
      err,
      "| lastError:",
      lastError,
    );
  }
}

/** Send an interview notification for a job. */
async function sendInterviewNotification(job: JobApplication): Promise<void> {
  const settings = (await chrome.storage.local.get("settings")) ?? {};
  if (settings.settings?.showNotifications === false) {
    return;
  }

  const notificationId = `interview-${job.id}`;
  try {
    const iconUrl = chrome.runtime.getURL("assets/icons/icon48.png");
    await chrome.notifications.create(notificationId, {
      type: "basic",
      iconUrl,
      title: `Interview: ${job.position} at ${job.company}`,
      message: "Your interview is starting now.",
      priority: 2,
      ...(!IS_FIREFOX && {
        buttons: [{ title: "Mark Done" }],
      }),
    });
  } catch (err) {
    const lastError = chrome.runtime.lastError;
    console.error(
      `[JobTracker] Failed to create notification ${notificationId}:`,
      err,
      "| lastError:",
      lastError,
    );
  }
}

/* ==========================================================================
   5. Lifecycle Listeners (Install, Startup, Alarms, Messages, Storage)
   ========================================================================== */
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  if (changes.jobApplications) {
    void refreshActionBadge();
    void rescheduleJobAlarms();
  }

  // When reminders change, re-schedule alarms for new/edited reminders and
  // cancel alarms for dismissed/deleted ones.
  if (changes.reminders) {
    const oldList: Reminder[] = Array.isArray(changes.reminders.oldValue)
      ? changes.reminders.oldValue
      : [];
    const newList: Reminder[] = Array.isArray(changes.reminders.newValue)
      ? changes.reminders.newValue
      : [];

    const oldIds = new Set(oldList.map((r) => r.id));

    // Cancel alarms for reminders that were removed or dismissed
    for (const old of oldList) {
      const stillExists = newList.some((r) => r.id === old.id);
      const nowDismissed =
        !stillExists || newList.find((r) => r.id === old.id)?.dismissed;
      if (!stillExists || nowDismissed) {
        void cancelReminderAlarm(old.id);
      }
    }

    // Schedule alarms for new or updated reminders
    for (const next of newList) {
      const wasDismissed = oldList.find((r) => r.id === next.id)?.dismissed;
      const changed =
        !oldIds.has(next.id) ||
        next.dismissed !== wasDismissed ||
        next.date !== oldList.find((r) => r.id === next.id)?.date;
      if (changed) {
        void scheduleReminderAlarm(next);
      }
    }

    void refreshReminderBadge();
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
