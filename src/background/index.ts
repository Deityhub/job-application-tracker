/**
 * Background Service Worker for Job Application Tracker
 * Handles alarms, context menus, notifications, and cross-tab communication
 */

import type { JobApplication, Reminder, JobSource } from '@shared/types';
import { jobStorage, reminderStorage, settingsStorage } from '@shared/storage';

// Alarm names
const ALARMS = {
  CHECK_REMINDERS: 'checkReminders',
  SYNC_DATA: 'syncData',
  CLEANUP_OLD: 'cleanupOld',
} as const;

// Initialize background worker
async function initialize(): Promise<void> {
  console.log('[JobTracker] Background worker initialized');

  // Create context menus
  await createContextMenus();

  // Set up alarms
  await setupAlarms();

  // Listen for messages from content scripts and popup
  setupMessageListeners();

  // Listen for alarms
  chrome.alarms.onAlarm.addListener(handleAlarm);

  // Listen for installation/update
  chrome.runtime.onInstalled.addListener(handleInstalled);
}

// Create context menu items
async function createContextMenus(): Promise<void> {
  try {
    // Remove existing menus first
    await chrome.contextMenus.removeAll();

    // Main menu
    chrome.contextMenus.create({
      id: 'job-tracker-root',
      title: 'Job Tracker',
      contexts: ['page', 'link', 'selection'],
    });

    // Save current page as job application
    chrome.contextMenus.create({
      id: 'save-job-page',
      parentId: 'job-tracker-root',
      title: 'Save this job posting',
      contexts: ['page'],
      documentUrlPatterns: [
        '*://*.linkedin.com/jobs/*',
        '*://*.indeed.com/*',
        '*://*.glassdoor.com/*',
        '*://*.wellfound.com/*',
        '*://*.lever.co/*',
        '*://*.greenhouse.io/*',
        '*://*.workday.com/*',
      ],
    });

    // Save selected text as note
    chrome.contextMenus.create({
      id: 'save-selection-note',
      parentId: 'job-tracker-root',
      title: 'Save selection as note',
      contexts: ['selection'],
    });

    // Separator
    chrome.contextMenus.create({
      id: 'separator-1',
      parentId: 'job-tracker-root',
      type: 'separator',
      contexts: ['page', 'link', 'selection'],
    });

    // Open tracker
    chrome.contextMenus.create({
      id: 'open-tracker',
      parentId: 'job-tracker-root',
      title: 'Open Job Tracker',
      contexts: ['page', 'link', 'selection'],
    });
  } catch (error) {
    console.error('[JobTracker] Failed to create context menus:', error);
  }
}

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  switch (info.menuItemId) {
    case 'save-job-page':
      await handleSaveJobPage(tab.id);
      break;
    case 'save-selection-note':
      await handleSaveSelectionNote(tab.id, info.selectionText);
      break;
    case 'open-tracker':
      chrome.action.openPopup();
      break;
  }
});

// Save current page as job application
async function handleSaveJobPage(tabId: number): Promise<void> {
  try {
    // Send message to content script to extract job data
    const response = await chrome.tabs.sendMessage(tabId, {
      type: 'EXTRACT_JOB_DATA',
    });

    if (response?.success && response.data) {
      // Open popup with pre-filled data
      await chrome.tabs.sendMessage(tabId, {
        type: 'SHOW_SAVE_CONFIRMATION',
        data: response.data,
      });
    } else {
      // Fallback: create basic entry from page info
      const tab = await chrome.tabs.get(tabId);
      if (tab.url && tab.title) {
        await createQuickJobEntry(tab.url, tab.title);
      }
    }
  } catch (error) {
    console.error('[JobTracker] Failed to save job page:', error);
    // Show notification
    await showNotification('Failed to save job', 'Could not extract job data from this page');
  }
}

// Save selected text as note to most recent application
async function handleSaveSelectionNote(_tabId: number, selectionText?: string): Promise<void> {
  if (!selectionText?.trim()) return;

  try {
    const apps = await jobStorage.getAll();
    if (apps.length === 0) {
      await showNotification('No applications', 'Create a job application first to add notes');
      return;
    }

    // Add to most recent application
    const latestApp = apps[0];
    const updatedNotes = [latestApp.notes, selectionText.trim()]
      .filter(Boolean)
      .join('\n\n---\n\n');

    await jobStorage.save({
      ...latestApp,
      notes: updatedNotes,
      updatedDate: new Date().toISOString(),
    });

    await showNotification('Note saved', `Added to "${latestApp.position} at ${latestApp.company}"`);
  } catch (error) {
    console.error('[JobTracker] Failed to save note:', error);
  }
}

// Create quick job entry from URL and title
async function createQuickJobEntry(url: string, title: string): Promise<void> {
  const source = detectSourceFromUrl(url);
  const { company, position } = parseTitle(title, source);

  const app = {
    id: crypto.randomUUID(),
    company,
    position,
    url,
    source,
    status: 'wishlist' as const,
    appliedDate: undefined,
    updatedDate: new Date().toISOString(),
    notes: `Saved from: ${url}`,
    tags: ['quick-save'],
  };

  await jobStorage.save(app);
  await showNotification('Job saved', `${position} at ${company}`);
}

// Parse job title to extract company and position
function parseTitle(title: string, source: JobSource): { company: string; position: string } {
  // Common patterns: "Position at Company" or "Company - Position"
  const patterns = [
    /^(.+?)\s+(?:at|@)\s+(.+?)(?:\s*[-|]\s*.*)?$/i,
    /^(.+?)\s*[-|]\s*(.+?)(?:\s*[-|]\s*.*)?$/,
  ];

  for (const pattern of patterns) {
    const match = title.match(pattern);
    if (match) {
      // Determine which is company vs position based on source
      if (source === 'linkedin') {
        // LinkedIn: "Software Engineer at Google"
        return { position: match[1].trim(), company: match[2].trim() };
      }
      // Generic: assume first is position, second is company
      return { position: match[1].trim(), company: match[2].trim() };
    }
  }

  // Fallback: split by common separators
  const parts = title.split(/\s+(?:at|@)\s+|\s*[-|]\s+/);
  if (parts.length >= 2) {
    return { position: parts[0].trim(), company: parts[1].trim() };
  }

  return { position: title, company: 'Unknown Company' };
}

// Detect source from URL
function detectSourceFromUrl(url: string): JobSource {
  const hostname = new URL(url).hostname.replace('www.', '');
  if (hostname.includes('linkedin.com')) return 'linkedin';
  if (hostname.includes('indeed.com')) return 'indeed';
  if (hostname.includes('glassdoor.com')) return 'glassdoor';
  if (hostname.includes('wellfound.com')) return 'wellfound';
  if (hostname.includes('lever.co')) return 'lever';
  if (hostname.includes('greenhouse.io')) return 'greenhouse';
  if (hostname.includes('workday.com')) return 'workday';
  return 'company-site';
}

// Set up recurring alarms
async function setupAlarms(): Promise<void> {
  // Clear existing alarms
  await chrome.alarms.clearAll();

  // Check reminders every 15 minutes
  await chrome.alarms.create(ALARMS.CHECK_REMINDERS, {
    periodInMinutes: 15,
  });

  // Sync data daily (placeholder for future cloud sync)
  await chrome.alarms.create(ALARMS.SYNC_DATA, {
    periodInMinutes: 60 * 24,
  });

  // Cleanup old dismissed reminders weekly
  await chrome.alarms.create(ALARMS.CLEANUP_OLD, {
    periodInMinutes: 60 * 24 * 7,
  });
}

// Handle alarms
async function handleAlarm(alarm: chrome.alarms.Alarm): Promise<void> {
  switch (alarm.name) {
    case ALARMS.CHECK_REMINDERS:
      await checkReminders();
      break;
    case ALARMS.SYNC_DATA:
      await syncData();
      break;
    case ALARMS.CLEANUP_OLD:
      await cleanupOldReminders();
      break;
  }
}

// Check for due reminders
async function checkReminders(): Promise<void> {
  const settings = await settingsStorage.get();
  if (!settings.showNotifications) return;

  const pending = await reminderStorage.getPending();
  for (const reminder of pending) {
    await showReminderNotification(reminder);
    await reminderStorage.dismiss(reminder.id);
  }
}

// Show reminder notification
async function showReminderNotification(reminder: Reminder): Promise<void> {
  const apps = await jobStorage.getAll();
  const job = apps.find(a => a.id === reminder.jobId);

  await chrome.notifications.create(`reminder-${reminder.id}`, {
    type: 'basic',
    iconUrl: 'assets/icons/icon48.png',
    title: `Job Tracker: ${reminder.type === 'followup' ? 'Follow-up' : 'Reminder'}`,
    message: job
      ? `${reminder.message}: ${job.position} at ${job.company}`
      : reminder.message,
    priority: 1,
    requireInteraction: true,
    buttons: [
      { title: 'Mark Done' },
      { title: 'Snooze 1 Day' },
    ],
  });
}

// Handle notification button clicks
chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (notificationId.startsWith('reminder-')) {
    const reminderId = notificationId.replace('reminder-', '');
    if (buttonIndex === 0) {
      // Mark done - already dismissed in checkReminders
    } else if (buttonIndex === 1) {
      // Snooze 1 day
      const reminders = await reminderStorage.getAll();
      const reminder = reminders.find(r => r.id === reminderId);
      if (reminder) {
        const newDate = new Date();
        newDate.setDate(newDate.getDate() + 1);
        reminder.date = newDate.toISOString();
        reminder.dismissed = false;
        await reminderStorage.save(reminder);
      }
    }
  }
});

// Handle notification clicks
chrome.notifications.onClicked.addListener(async (notificationId) => {
  if (notificationId.startsWith('reminder-')) {
    const reminderId = notificationId.replace('reminder-', '');
    const reminders = await reminderStorage.getAll();
    const reminder = reminders.find(r => r.id === reminderId);
    if (reminder) {
      // Open options page to the job
      chrome.runtime.openOptionsPage();
    }
  }
});

// Placeholder for future cloud sync
async function syncData(): Promise<void> {
  console.log('[JobTracker] Sync check - local only mode');
  // Future: implement cloud sync here
}

// Cleanup old dismissed reminders
async function cleanupOldReminders(): Promise<void> {
  const reminders = await reminderStorage.getAll();
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const toKeep = reminders.filter(
    r => !r.dismissed || new Date(r.date) > thirtyDaysAgo
  );

  if (toKeep.length !== reminders.length) {
    // We need to clear and re-save (no bulk delete in our storage)
    await chrome.storage.local.set({ [REMINDERS_KEY]: toKeep });
  }
}

// Handle extension install/update
async function handleInstalled(details: chrome.runtime.InstalledDetails): Promise<void> {
  if (details.reason === 'install') {
    // Set default settings
    await settingsStorage.set({
      autoDetectEnabled: true,
      reminderDefaultDays: 7,
      theme: 'system',
      compactView: false,
      showNotifications: true,
      currency: 'USD',
    });

    // Open welcome page
    chrome.tabs.create({
      url: chrome.runtime.getURL('options.html#welcome'),
    });
  } else if (details.reason === 'update') {
    console.log('[JobTracker] Updated to version', chrome.runtime.getManifest().version);
    // Handle migrations if needed
  }
}

// Message listener for cross-component communication
function setupMessageListeners(): void {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleMessage(message, sender).then(sendResponse).catch(console.error);
    return true; // Keep channel open for async response
  });
}

async function handleMessage(
  message: { type: string; payload?: unknown },
  _sender: chrome.runtime.MessageSender
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  try {
    switch (message.type) {
      case 'GET_APPLICATIONS': {
        const apps = await jobStorage.getAll();
        return { success: true, data: apps };
      }
      case 'GET_STATS': {
        const stats = await jobStorage.getStats();
        return { success: true, data: stats };
      }
      case 'SAVE_APPLICATION': {
        const app = message.payload as JobApplication;
        await jobStorage.save(app);
        return { success: true };
      }
      case 'DELETE_APPLICATION': {
        const id = message.payload as string;
        await jobStorage.delete(id);
        return { success: true };
      }
      case 'CREATE_REMINDER': {
        const reminder = message.payload as Reminder;
        await reminderStorage.save(reminder);
        return { success: true };
      }
      case 'CHECK_REMINDERS': {
        await checkReminders();
        return { success: true };
      }
      case 'OPEN_OPTIONS': {
        chrome.runtime.openOptionsPage();
        return { success: true };
      }
      default:
        return { success: false, error: `Unknown message type: ${message.type}` };
    }
  } catch (error) {
    return { success: false, error: String(error) };
  }
}

// Show generic notification
async function showNotification(title: string, message: string): Promise<void> {
  await chrome.notifications.create(`job-tracker-${Date.now()}`, {
    type: 'basic',
    iconUrl: 'assets/icons/icon48.png',
    title,
    message,
    priority: 0,
  });
}

// Handle keyboard shortcut
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'open-popup') {
    chrome.action.openPopup();
  }
});

// Storage key for reminders (used in cleanup)
const REMINDERS_KEY = 'reminders';

// Initialize on startup
initialize();

// Export for testing
export { initialize, handleAlarm, checkReminders };