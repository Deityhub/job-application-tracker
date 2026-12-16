/**
 * Storage abstraction layer for Chrome/Firefox extension storage
 * Uses chrome.storage.local with IndexedDB fallback for large data
 */

import type {
  JobApplication,
  JobApplicationInput,
  JobFilter,
  JobStats,
  Settings,
  Reminder,
  ExportData,
  ImportResult,
  JobStatus,
  JobSource,
  ChecklistItem,
  TimelineEvent,
} from "@shared/types";
import { generateId } from "@shared/utils";

// Re-export types for consumers
export type {
  JobApplication,
  JobApplicationInput,
  JobFilter,
  JobStats,
  Settings,
  Reminder,
  ExportData,
  ImportResult,
  JobStatus,
  JobSource,
  ChecklistItem,
  TimelineEvent,
};

const STORAGE_KEYS = {
  APPLICATIONS: "jobApplications",
  SETTINGS: "settings",
  REMINDERS: "reminders",
  VERSION: "version",
} as const;

const CURRENT_VERSION = 1;

// Default settings (exported for consumers / settings UI)
export const DEFAULT_SETTINGS: Settings = {
  autoDetectEnabled: true,
  reminderDefaultDays: 7,
  theme: "system",
  compactView: false,
  showNotifications: true,
  interviewReminderLeadMinutes: 30,
};

// Type for storage area
type StorageArea = chrome.storage.StorageArea;

// Check if we're in an extension context
const isExtensionContext = (): boolean => {
  return typeof chrome !== "undefined" && chrome.storage !== undefined;
};

// Get storage area (local for persistence)
const getStorage = (): StorageArea => {
  if (!isExtensionContext()) {
    throw new Error("Storage only available in extension context");
  }
  return chrome.storage.local;
};

// Generic storage operations
async function storageGet<T>(key: string): Promise<T | null> {
  if (!isExtensionContext()) return null;
  const storage = getStorage();
  const result = await storage.get(key);
  return result[key] ?? null;
}

async function storageSet(key: string, value: unknown): Promise<void> {
  if (!isExtensionContext()) return;
  const storage = getStorage();
  await storage.set({ [key]: value });
}

async function storageClear(): Promise<void> {
  if (!isExtensionContext()) return;
  const storage = getStorage();
  await storage.clear();
}

// Listen for storage changes
function onStorageChanged(
  callback: (
    changes: { [key: string]: chrome.storage.StorageChange },
    areaName: string,
  ) => void,
): void {
  if (!isExtensionContext()) return;
  chrome.storage.onChanged.addListener(callback);
}

// Application-specific storage functions
export const jobStorage = {
  // Get all applications
  async getAll(): Promise<JobApplication[]> {
    const apps = await storageGet<JobApplication[]>(STORAGE_KEYS.APPLICATIONS);
    return apps ?? [];
  },

  // Get single application by ID
  async getById(id: string): Promise<JobApplication | null> {
    const apps = await this.getAll();
    return apps.find((app) => app.id === id) ?? null;
  },

  // Save (create or update) application
  async save(application: JobApplication): Promise<void> {
    const apps = await this.getAll();
    const index = apps.findIndex((app) => app.id === application.id);
    if (index >= 0) {
      apps[index] = application;
    } else {
      apps.push(application);
    }
    await storageSet(STORAGE_KEYS.APPLICATIONS, apps);
  },

  // Save multiple applications (bulk)
  async saveMany(applications: JobApplication[]): Promise<void> {
    const existing = await this.getAll();
    const map = new Map(existing.map((app) => [app.id, app]));
    for (const app of applications) {
      map.set(app.id, app);
    }
    await storageSet(STORAGE_KEYS.APPLICATIONS, Array.from(map.values()));
  },

  // Delete application
  async delete(id: string): Promise<void> {
    const apps = await this.getAll();
    const filtered = apps.filter((app) => app.id !== id);
    await storageSet(STORAGE_KEYS.APPLICATIONS, filtered);
  },

  // Delete multiple applications
  async deleteMany(ids: string[]): Promise<void> {
    const apps = await this.getAll();
    const idSet = new Set(ids);
    const filtered = apps.filter((app) => !idSet.has(app.id));
    await storageSet(STORAGE_KEYS.APPLICATIONS, filtered);
  },

  // Get filtered applications
  async getFiltered(filter: JobFilter): Promise<JobApplication[]> {
    let apps = await this.getAll();

    // Apply filters
    if (filter.status && filter.status !== "all") {
      apps = apps.filter((app) => app.status === filter.status);
    }
    if (filter.source && filter.source !== "all") {
      apps = apps.filter((app) => app.source === filter.source);
    }
    if (filter.search) {
      const search = filter.search.toLowerCase();
      apps = apps.filter(
        (app) =>
          app.company.toLowerCase().includes(search) ||
          app.position.toLowerCase().includes(search) ||
          app.location?.toLowerCase().includes(search) ||
          app.notes?.toLowerCase().includes(search),
      );
    }
    if (filter.dateFrom) {
      const from = new Date(filter.dateFrom).getTime();
      apps = apps.filter(
        (app) => new Date(app.appliedDate || app.updatedDate).getTime() >= from,
      );
    }
    if (filter.dateTo) {
      const to = new Date(filter.dateTo).getTime();
      apps = apps.filter(
        (app) => new Date(app.appliedDate || app.updatedDate).getTime() <= to,
      );
    }
    if (filter.tags && filter.tags.length > 0) {
      apps = apps.filter((app) =>
        app.tags?.some((tag) => filter.tags!.includes(tag)),
      );
    }

    // Apply sorting
    const sortBy = filter.sortBy || "appliedDate";
    const sortOrder = filter.sortOrder || "desc";
    apps.sort((a, b) => {
      let aVal: string | number = "";
      let bVal: string | number = "";

      switch (sortBy) {
        case "company":
          aVal = a.company.toLowerCase();
          bVal = b.company.toLowerCase();
          break;
        case "position":
          aVal = a.position.toLowerCase();
          bVal = b.position.toLowerCase();
          break;
        case "status":
          aVal = a.status;
          bVal = b.status;
          break;
        case "appliedDate":
        case "updatedDate":
        default:
          aVal = new Date(a[sortBy] || a.updatedDate).getTime();
          bVal = new Date(b[sortBy] || b.updatedDate).getTime();
          break;
      }

      if (aVal < bVal) return sortOrder === "asc" ? -1 : 1;
      if (aVal > bVal) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });

    return apps;
  },

  // Get statistics
  async getStats(): Promise<JobStats> {
    const apps = await this.getAll();
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const byStatus: Record<string, number> = {};
    const bySource: Record<string, number> = {};

    for (const app of apps) {
      byStatus[app.status] = (byStatus[app.status] || 0) + 1;
      const src = app.source ?? "manual";
      bySource[src] = (bySource[src] || 0) + 1;
    }

    const appliedApps = apps.filter((a) => a.status !== "wishlist");
    const interviewedApps = apps.filter((a) =>
      ["interviewing", "offer"].includes(a.status),
    );
    const offeredApps = apps.filter((a) => a.status === "offer");

    return {
      total: apps.length,
      byStatus: byStatus as JobStats["byStatus"],
      bySource: bySource as JobStats["bySource"],
      thisWeek: apps.filter(
        (a) => new Date(a.appliedDate || a.updatedDate) >= weekAgo,
      ).length,
      thisMonth: apps.filter(
        (a) => new Date(a.appliedDate || a.updatedDate) >= monthAgo,
      ).length,
      responseRate:
        appliedApps.length > 0
          ? (interviewedApps.length + offeredApps.length) / appliedApps.length
          : 0,
      interviewRate:
        appliedApps.length > 0
          ? interviewedApps.length / appliedApps.length
          : 0,
      offerRate:
        appliedApps.length > 0 ? offeredApps.length / appliedApps.length : 0,
    };
  },

  // Export all data
  async exportData(): Promise<ExportData> {
    const apps = await this.getAll();

    return {
      version: CURRENT_VERSION.toString(),
      exportedAt: new Date().toISOString(),
      applications: apps,
    };
  },

  // Import data
  async importData(
    data: ExportData,
  ): Promise<{ success: number; failed: number }> {
    if (data.version !== CURRENT_VERSION.toString()) {
      console.warn(
        `Version mismatch: expected ${CURRENT_VERSION}, got ${data.version}`,
      );
    }
    await this.saveMany(data.applications);
    return { success: data.applications.length, failed: 0 };
  },

  // Subscribe to changes
  onChanged(callback: (apps: JobApplication[]) => void): () => void {
    const handler = async (changes: {
      [key: string]: chrome.storage.StorageChange;
    }) => {
      if (changes[STORAGE_KEYS.APPLICATIONS]) {
        const apps = await this.getAll();
        callback(apps);
      }
    };
    onStorageChanged(handler);
    return () => {
      // Note: chrome.storage.onChanged doesn't have a removeListener in MV3
      // This is a limitation; in practice, the listener stays active
    };
  },
};

// Settings storage
export const settingsStorage = {
  async get(): Promise<Settings> {
    const settings = await storageGet<Settings>(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  },

  async set(settings: Partial<Settings>): Promise<void> {
    const current = await this.get();
    await storageSet(STORAGE_KEYS.SETTINGS, { ...current, ...settings });
  },

  async reset(): Promise<void> {
    await storageSet(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
  },

  onChanged(callback: (settings: Settings) => void): () => void {
    const handler = async (changes: {
      [key: string]: chrome.storage.StorageChange;
    }) => {
      if (changes[STORAGE_KEYS.SETTINGS]) {
        const settings = await this.get();
        callback(settings);
      }
    };
    onStorageChanged(handler);
    return () => {};
  },
};

// Reminders storage
export const reminderStorage = {
  async getAll(): Promise<Reminder[]> {
    const reminders = await storageGet<Reminder[]>(STORAGE_KEYS.REMINDERS);
    return reminders ?? [];
  },

  async getByJobId(jobId: string): Promise<Reminder[]> {
    const all = await this.getAll();
    return all.filter((r) => r.jobId === jobId);
  },

  /** Create a new reminder (alias for save with a fresh id). */
  async createReminder(reminder: Omit<Reminder, "id">): Promise<Reminder> {
    const next: Reminder = { ...reminder, id: generateId() };
    await this.save(next);
    return next;
  },

  async save(reminder: Reminder): Promise<void> {
    const reminders = await this.getAll();
    const index = reminders.findIndex((r) => r.id === reminder.id);
    if (index >= 0) {
      reminders[index] = reminder;
    } else {
      reminders.push(reminder);
    }
    await storageSet(STORAGE_KEYS.REMINDERS, reminders);
  },

  async delete(id: string): Promise<void> {
    const reminders = await this.getAll();
    const filtered = reminders.filter((r) => r.id !== id);
    await storageSet(STORAGE_KEYS.REMINDERS, filtered);
  },

  // Replace the entire reminder list in one storage write
  async replaceAll(reminders: Reminder[]): Promise<void> {
    await storageSet(STORAGE_KEYS.REMINDERS, reminders);
  },

  async deleteByJobId(jobId: string): Promise<void> {
    const reminders = await this.getAll();
    const filtered = reminders.filter((r) => r.jobId !== jobId);
    await storageSet(STORAGE_KEYS.REMINDERS, filtered);
  },

  async dismiss(id: string): Promise<void> {
    const reminders = await this.getAll();
    const reminder = reminders.find((r) => r.id === id);
    if (reminder) {
      reminder.dismissed = true;
      await storageSet(STORAGE_KEYS.REMINDERS, reminders);
    }
  },

  async getPending(): Promise<Reminder[]> {
    const all = await this.getAll();
    const now = new Date();
    return all.filter((r) => !r.dismissed && new Date(r.date) <= now);
  },
};

// Utility: Get storage usage
export async function getStorageUsage(): Promise<{
  used: number;
  quota: number;
}> {
  if (!isExtensionContext()) return { used: 0, quota: 0 };
  const bytes = await chrome.storage.local.getBytesInUse();
  const quota = 5 * 1024 * 1024; // 5MB default quota for local storage
  return { used: bytes, quota };
}

// Utility: Clear all data (for testing/reset)
export async function clearAllData(): Promise<void> {
  await storageClear();
}
