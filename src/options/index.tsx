/**
 * Options Page - Full Dashboard for Job Application Tracker
 * Kanban board, list view, filters, export/import, settings
 * Uses shared type system (src/shared/types) as single source of truth
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import {
  STATUS_CONFIG,
  STATUS_ORDER,
  SOURCE_CONFIG,
  DOCUMENT_TYPE_CONFIG,
  type JobApplication,
  type JobStatus,
  type JobSource,
  type InterviewEvent,
  type JobDocument,
  type DocumentType,
  type Settings,
  type Reminder,
} from "@shared/types";
import { DEFAULT_SETTINGS, settingsStorage, reminderStorage } from "@shared/storage";
import {
  cancelReminderAlarm,
  hasUpcomingInterview,
  queueReminderWrite,
  scheduleJobAlarms,
  scheduleReminderAlarm,
  syncInterviewReminders,
  syncInterviewRemindersBatch,
} from "@shared/reminders";
import { DatePicker, DateTimePicker } from "@shared/components";
import {
  Currency,
  SUPPORTED_CURRENCIES,
  CURRENCY_LABELS,
  prepareSalaryForStorage,
  formatSalary,
} from "@shared/currency";
import "./styles.css";
import {
  formatDate,
  formatDateTime,
  generateId,
  isOverdue as isOverdueUtil,
  isDueSoon as isDueSoonUtil,
  multiSort,
} from "@shared/utils";
import {
  Layout,
  Calendar,
  Quote,
  Gear,
  Sun,
  Moon,
  Edit as EditIcon,
  X as XIcon,
  Trash as TrashIcon,
  Search,
  ArrowUp as SortAscIcon,
  ArrowDown as SortDescIcon,
  Clock,
  ChevronDown,
  ChevronUp,
  CheckCircle,
} from "@shared/icons";
import BrandIcon from "@/shared/icons/BrandIcon";

/* ==========================================================================
   Theme Initialization (runs before React mounts to prevent flicker)
   ========================================================================== */
type ThemeMode = "light" | "dark" | "system";

function resolveStoredTheme(): ThemeMode {
  const stored = sessionStorage.getItem("jt-theme");
  if (stored === "light" || stored === "dark" || stored === "system") {
    return stored;
  }
  return "light";
}

function applyStoredTheme(): void {
  chrome.storage.local.get(["theme", "jt_theme"], (result) => {
    const stored = result ?? {};
    let theme: ThemeMode = (stored.theme ||
      stored.jt_theme ||
      "light") as ThemeMode;
    if (theme === "system") {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    document.documentElement.setAttribute("data-theme", theme);
    sessionStorage.setItem("jt-theme", theme);
  });
}

applyStoredTheme();

/* ==========================================================================
   Type Aliases & Constants (UI-specific, not data shape)
   ========================================================================== */
type SidebarSection = "all" | "interviews" | "snippets" | "reminders" | "settings";
type LayoutMode = "table" | "board";
type SortField = "company" | "position" | "status" | "appliedDate";

function formatTodayISO(): string {
  return new Date().toISOString();
}

/** Full ISO datetime string with milliseconds (YYYY-MM-DDTHH:mm:ss.sssZ). */
function formatNowISO(): string {
  return new Date().toISOString();
}

/** Extract YYYY-MM-DD from an ISO datetime string for <input type="date">. */
function isoToDate(iso: string | undefined): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

/** Convert ISO datetime to YYYY-MM-DDTHH:MM for <input type="datetime-local">. */
function isoToDatetimeLocal(iso: string | undefined): string {
  if (!iso) return "";
  // Take first 16 chars (YYYY-MM-DDTHH:MM)
  return iso.slice(0, 16);
}

/** Render text content preserving newlines (converts \n to <br>). */
function renderNotes(text: string | undefined): JSX.Element | null {
  if (!text) return null;
  const lines = text.split("\n");
  return (
    <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {line}
          {i < lines.length - 1 && <br />}
        </React.Fragment>
      ))}
    </span>
  );
}

/** Render locationOrLink: URLs become clickable "Interview link" anchors,
 *  non-URL text is rendered alongside. Prevents long URLs from overflowing. */
function renderInterviewLinks(locationOrLink: string | undefined): JSX.Element | null {
  if (!locationOrLink) return null;
  const urlRegex = /(https?:\/\/[^\s]+|www\.[^\s]+)/g;
  const urlTestRegex = /^(https?:\/\/[^\s]+|www\.[^\s]+)$/;
  const parts = locationOrLink.split(urlRegex);
  return (
    <span
      style={{
        whiteSpace: "pre-wrap",
        wordBreak: "break-word",
      }}
    >
      {parts.map((part, i) => {
        const isUrl = urlTestRegex.test(part);
        if (isUrl) {
          return (
            <a
              key={`url-${i}`}
              href={part}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                color: "var(--accent-primary)",
                textDecoration: "underline",
                wordBreak: "break-all",
              }}
            >
              Interview link
            </a>
          );
        }
        return <span key={`text-${i}`}>{part}</span>;
      })}
    </span>
  );
}

const DOC_DEFAULT = {
  type: "resume" as DocumentType,
}

/* ==========================================================================
   Options Dashboard Application Component
   ========================================================================== */
const OptionsApp: React.FC = () => {
  const [jobs, setJobs] = useState<JobApplication[]>([]);
  const [theme, setTheme] = useState<ThemeMode>(resolveStoredTheme());

  // Settings state
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsPending, setSettingsPending] = useState<Partial<Settings>>({});

  // Reminders state
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [reminderDraft, setReminderDraft] = useState<Partial<Reminder>>({});
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [isAddReminderOpen, setIsAddReminderOpen] = useState<boolean>(false);

  // Navigation, Layout, Filtering & Sorting
  const [activeNav, setActiveNav] = useState<SidebarSection>("all");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("table");
  const [statusFilter, setStatusFilter] = useState<"All" | JobStatus>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortField, setSortField] = useState<SortField>("appliedDate");
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  // Job Detail Overlay State (side overlay — does not compress board/table)
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  // Update URL with/without jobId without causing a page reload
  const updateUrlJobId = useCallback((jobId: string | null) => {
    const url = new URL(window.location.href);
    if (jobId) {
      url.searchParams.set("jobId", jobId);
    } else {
      url.searchParams.delete("jobId");
    }
    window.history.replaceState({}, "", url.toString());
  }, []);

  // Wrapper around setSelectedJobId that also updates the URL
  const setSelectedJobIdWithUrl = useCallback((jobId: string | null) => {
    setSelectedJobId(jobId);
    updateUrlJobId(jobId);
  }, [updateUrlJobId]);

  // Close overlay and reset edit mode
  const closeOverlay = useCallback(() => {
    setSelectedJobIdWithUrl(null);
    setIsEditMode(false);
  }, [setSelectedJobIdWithUrl]);
  const [readerNotes, setReaderNotes] = useState<string>("");
  const [readerSnippet, setReaderSnippet] = useState<string>("");
  const [newCheckText, setNewCheckText] = useState<string>("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline "+ Add Role" Composer State
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newCompany, setNewCompany] = useState<string>("");
  const [newSalary, setNewSalary] = useState<string>("");
  const [newCurrency, setNewCurrency] = useState<Currency>("USD");
  const [newUrl, setNewUrl] = useState<string>("");

  // Kanban Drag-and-Drop State
  const [draggedJobId, setDraggedJobId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<JobStatus | null>(null);

  // Reader Edit Mode State (inside overlay)
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [editForm, setEditForm] = useState<Partial<JobApplication>>({});
  const [editInterviews, setEditInterviews] = useState<InterviewEvent[]>([]);
  const [editDocuments, setEditDocuments] = useState<JobDocument[]>([]);
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editInterviewDraft, setEditInterviewDraft] = useState<
    Partial<InterviewEvent>
  >({});
  const [addInterviewDraft, setAddInterviewDraft] = useState<
    Partial<InterviewEvent>
  >({});
  const [editDocumentDraft, setEditDocumentDraft] = useState<
    Partial<JobDocument>
  >(DOC_DEFAULT);
  const [editingInterviewId, setEditingInterviewId] = useState<string | null>(
    null
  );
  const [editingDocumentId, setEditingDocumentId] = useState<string | null>(
    null
  );

  // Non-blocking Toast Banner
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const dialogSearchInputRef = useRef<HTMLInputElement | null>(null);
  const dialogResultsRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reminderDialogInputRef = useRef<HTMLInputElement | null>(null);

  // Quick Search Dialog (Cmd/Ctrl+K) state
  const [searchDialogOpen, setSearchDialogOpen] = useState<boolean>(false);
  const [dialogSearchQuery, setDialogSearchQuery] = useState<string>("");
  const [selectedResultIndex, setSelectedResultIndex] = useState<number>(-1);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2500);
  }, []);

  // Apply theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Initial Load from chrome.storage.local + Query Param Selection
  useEffect(() => {
    let isMounted = true;

    async function loadInitialData() {
      try {
        const all = (await chrome.storage.local.get(null)) ?? {};
        if (!isMounted) return;

        const rawJobs = Array.isArray(all.jobApplications)
          ? all.jobApplications
          : [];
        setJobs(rawJobs as JobApplication[]);

        // Load settings (merge defaults with stored)
        const storedSettings = await settingsStorage.get();
        setSettings(storedSettings);
        setSettingsPending({});

        // Load reminders
        const rawReminders = await reminderStorage.getAll();
        setReminders(rawReminders);

        const storedTheme = (all.theme || all.jt_theme) as
          | ThemeMode
          | undefined;
        if (
          storedTheme === "light" ||
          storedTheme === "dark" ||
          storedTheme === "system"
        ) {
          setTheme(storedTheme);
        }

        // Open requested job from ?jobId=... only
        const params = new URLSearchParams(window.location.search);
        const requestedId = params.get("jobId");
        if (
          requestedId &&
          rawJobs.some((j: JobApplication) => j.id === requestedId)
        ) {
          setSelectedJobId(requestedId);
          updateUrlJobId(requestedId);
        } else if (requestedId) {
          // Job ID in URL but job doesn't exist - clean up URL
          updateUrlJobId(null);
        }
      } catch (err) {
        console.error("[JobTracker Options] Failed to load storage:", err);
      }
    }

    loadInitialData();

    // Live sync when jobs/settings/theme are saved from Popup or Content Script pill
    const handleStorageChange = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      if (areaName !== "local") return;
      if (changes.jobApplications?.newValue) {
        setJobs(changes.jobApplications.newValue as JobApplication[]);
      }
      if (changes.settings?.newValue) {
        const merged = {
          ...DEFAULT_SETTINGS,
          ...(changes.settings.newValue as object),
        };
        setSettings(merged);
      }
      if (changes.theme?.newValue) {
        setTheme(changes.theme.newValue as ThemeMode);
        sessionStorage.setItem("jt-theme", changes.theme.newValue as string);
      }
      if (changes.jt_theme?.newValue) {
        setTheme(changes.jt_theme.newValue as ThemeMode);
        sessionStorage.setItem("jt-theme", changes.jt_theme.newValue as string);
      }
      if (changes.reminders?.newValue) {
        setReminders(changes.reminders.newValue as Reminder[]);
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      isMounted = false;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistJobs = useCallback(async (nextJobs: JobApplication[]) => {
    setJobs(nextJobs);
    await chrome.storage.local.set({ jobApplications: nextJobs });
  }, []);

  const persistReminders = useCallback(async (nextReminders: Reminder[]) => {
    setReminders(nextReminders);
    // reminderStorage.save reads + writes the full list per call, so persist
    // each reminder sequentially to keep the canonical storage in sync.
    // Serialized against interview-reminder syncs in this page.
    await queueReminderWrite(async () => {
      for (const reminder of nextReminders) {
        await reminderStorage.save(reminder);
      }
    });
  }, []);

  // Selected job object for the detail overlay
  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId]
  );

  // Sync draft notes & snippet fields when selected job changes
  useEffect(() => {
    setConfirmDeleteId(null);
    setNewCheckText("");
    if (selectedJob) {
      setReaderNotes(selectedJob.notes || "");
      setReaderSnippet(selectedJob.snippet || "");
    }
  }, [selectedJob]);

  // Sync edit form state when selected job changes or edit mode toggles
  useEffect(() => {
    if (selectedJob && isEditMode) {
      setEditForm({
        company: selectedJob.company,
        position: selectedJob.position,
        location: selectedJob.location,
        url: selectedJob.url,
        source: selectedJob.source,
        appliedDate: isoToDate(selectedJob.appliedDate),
        salaryRange: selectedJob.salaryRange,
        currency: selectedJob.currency,
        contactPerson: selectedJob.contactPerson,
        contactEmail: selectedJob.contactEmail,
        followUpDate: isoToDate(selectedJob.followUpDate),
        interviewDate: isoToDatetimeLocal(selectedJob.interviewDate),
      });
      setEditInterviews(selectedJob.interviews || []);
      setEditDocuments(selectedJob.documents || []);
      setEditTags(selectedJob.tags || []);
    } else if (!isEditMode) {
      setEditForm({});
      setEditInterviews([]);
      setEditDocuments([]);
      setEditTags([]);
      setEditingInterviewId(null);
      setEditingDocumentId(null);
      setEditInterviewDraft({});
      setEditDocumentDraft(DOC_DEFAULT);
    }
  }, [selectedJob, isEditMode]);

  // Filtered & sorted jobs for Table & Board views
  const filteredJobs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return jobs
      .filter((job) => {
        if (activeNav === "interviews" && job.status !== "interviewing")
          return false;
        if (
          statusFilter !== "All" &&
          job.status !== (statusFilter as JobStatus)
        )
          return false;
        if (!q) return true;
        return (
          job.company.toLowerCase().includes(q) ||
          job.position.toLowerCase().includes(q) ||
          (job.notes || "").toLowerCase().includes(q) ||
          (job.snippet || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const valA = String(a[sortField] || "").toLowerCase();
        const valB = String(b[sortField] || "").toLowerCase();
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
  }, [jobs, activeNav, statusFilter, searchQuery, sortField, sortAsc]);

  // Search dialog results (global, ignores nav/status filters)
  const dialogSearchResults = useMemo(() => {
    const q = dialogSearchQuery.toLowerCase().trim();
    if (!q) return [];
    return jobs.filter(
      (job) =>
        job.company.toLowerCase().includes(q) ||
        job.position.toLowerCase().includes(q) ||
        (job.notes || "").toLowerCase().includes(q) ||
        (job.snippet || "").toLowerCase().includes(q)
    );
  }, [jobs, dialogSearchQuery]);

  // Select a search result: close dialog + open job detail overlay
  const handleSelectSearchResult = useCallback((jobId: string) => {
    setSearchDialogOpen(false);
    setDialogSearchQuery("");
    setSelectedJobIdWithUrl(jobId);
  }, [setSelectedJobIdWithUrl]);

  // Keyboard shortcut: Cmd/Ctrl+K opens the quick search dialog;
  // while open, arrow keys navigate results and Enter selects.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchDialogOpen(true);
        setDialogSearchQuery("");
        setSelectedResultIndex(-1);
        return;
      }

      if (!searchDialogOpen) return;

      if (e.key === "Escape") {
        e.preventDefault();
        setSearchDialogOpen(false);
        setDialogSearchQuery("");
        setSelectedResultIndex(-1);
        return;
      }

      if (dialogSearchResults.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedResultIndex((prev) =>
          prev >= dialogSearchResults.length - 1 ? 0 : prev + 1
        );
        return;
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedResultIndex((prev) =>
          prev <= 0 ? dialogSearchResults.length - 1 : prev - 1
        );
        return;
      }

      if (e.key === "Enter") {
        e.preventDefault();
        const selected = dialogSearchResults[selectedResultIndex];
        if (selected) {
          handleSelectSearchResult(selected.id);
        }
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    searchDialogOpen,
    dialogSearchResults,
    selectedResultIndex,
    handleSelectSearchResult,
  ]);

  // Scroll the selected search result into view
  useEffect(() => {
    if (!searchDialogOpen || !dialogResultsRef.current) return;
    const selectedEl = dialogResultsRef.current.querySelector(
      '[data-selected="true"]'
    ) as HTMLElement | null;
    if (selectedEl) {
      selectedEl.scrollIntoView({ block: "nearest" });
    }
  }, [searchDialogOpen, selectedResultIndex, dialogSearchResults]);

  /* ========================================================================
     CRUD & Interactive Handlers
     ======================================================================== */
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === "company" || field === "position");
    }
  };

  const handleAddManualJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newCompany.trim()) return;

    const now = formatNowISO();
    const today = formatTodayISO();
    const createdId = `job-${Date.now()}`;
    const created: JobApplication = {
      id: createdId,
      company: newCompany.trim(),
      position: newTitle.trim(),
      url: newUrl.trim() || "https://example.com",
      ...prepareSalaryForStorage({ salary: newSalary.trim(), currency: newCurrency }),
      status: "wishlist",
      appliedDate: today,
      updatedDate: today,
      notes: "",
      checklist: [
        {
          id: `chk-${Date.now()}-1`,
          jobId: createdId,
          text: "Tailor CV & submit application",
          done: false,
        },
      ],
      timeline: [
        {
          id: `tl-${Date.now()}-1`,
          label: "Added to Job Tracker",
          date: now,
        },
      ],
    };

    await persistJobs([created, ...jobs]);
    setSelectedJobIdWithUrl(created.id);
    setNewTitle("");
    setNewCompany("");
    setNewSalary("");
    setNewUrl("");
    setNewCurrency("USD");
    setIsAddOpen(false);
    showToast(`Added ${created.company} — ${created.position}`);
  };

  const handleStageChange = async (jobId: string, nextStatus: JobStatus) => {
    const now = formatNowISO();
    const today = formatTodayISO();
    const updated = jobs.map((job) => {
      if (job.id !== jobId || job.status === nextStatus) return job;
      const existingTimeline = job.timeline || [
        {
          id: `tl-init-${job.id}`,
          label: "Saved to Job Tracker",
          date: job.appliedDate || now,
        },
      ];
      return {
        ...job,
        status: nextStatus,
        updatedDate: today,
        timeline: [
          ...existingTimeline,
          {
            id: `tl-${Date.now()}`,
            label: `Moved to ${STATUS_CONFIG[nextStatus].label}`,
            date: now,
          },
        ],
      };
    });

    await persistJobs(updated);
    showToast(`Moved to ${STATUS_CONFIG[nextStatus].label}`);
  };

  const handleSaveReaderDetails = async (silent = false) => {
    if (!selectedJob) return;
    const today = formatTodayISO();
    const updated = jobs.map((job) =>
      job.id === selectedJob.id
        ? {
            ...job,
            notes: readerNotes.trim(),
            snippet: readerSnippet.trim() || undefined,
            updatedDate: today,
          }
        : job
    );
    await persistJobs(updated);
    if (!silent) showToast("Details & notes saved");
  };

  // ==========================================================================
  // Reminders Handlers
  // ==========================================================================
  const handleToggleReminderGroup = (companyKey: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(companyKey)) next.delete(companyKey);
      else next.add(companyKey);
      return next;
    });
  };

  const handleTestNotification = async () => {
    const testId = `test-${Date.now()}`;
    try {
      const iconUrl = chrome.runtime.getURL("assets/icons/icon48.png");
      const isFirefox = navigator.userAgent.toLowerCase().includes("firefox");
      await chrome.notifications.create(testId, {
        type: "basic",
        iconUrl,
        title: "Job Tracker — Test Notification",
        message: "If you see this, notifications are working!",
        priority: 2,
        ...(!isFirefox && {
          buttons: [{ title: "Dismiss" }],
        }),
      });
    } catch (err) {
      const lastError = chrome.runtime.lastError;
      console.error(
        `[JobTracker] Failed to create test notification:`,
        err,
        "| lastError:",
        lastError,
      );
    }
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const jobId = reminderDraft.jobId?.trim() || undefined;
    const message = reminderDraft.message?.trim();
    const date = reminderDraft.date;
    const type = reminderDraft.type;
    if (!message || !date || !type) return;

    const next: Reminder = {
      id: generateId(),
      jobId,
      type,
      date,
      message,
      dismissed: false,
    };
    const updated = [...reminders, next];
    await persistReminders(updated);
    scheduleReminderAlarm(next);
    setReminderDraft({});
    setIsAddReminderOpen(false);
    setExpandedGroups(new Set());
    showToast("Reminder created");
  };

  const handleEditReminder = (reminder: Reminder) => {
    setEditingReminderId(reminder.id);
    setReminderDraft({
      jobId: reminder.jobId ?? "",
      message: reminder.message,
      date: reminder.date,
      type: reminder.type,
    });
  };

  const handleSaveEditReminder = async () => {
    if (!editingReminderId) return;
    const message = reminderDraft.message?.trim();
    const date = reminderDraft.date;
    const type = reminderDraft.type;
    if (!message || !date || !type) return;

    const updated = reminders.map((r) =>
      r.id === editingReminderId
        ? {
            ...r,
            jobId: reminderDraft.jobId?.trim() || undefined,
            message,
            date,
            type,
          }
        : r
    );
    await persistReminders(updated);
    const updatedReminder = reminders.find((r) => r.id === editingReminderId);
    if (updatedReminder) {
      scheduleReminderAlarm(updatedReminder);
    }
    setEditingReminderId(null);
    setReminderDraft({});
    showToast("Reminder updated");
  };

  const handleCancelEditReminder = useCallback(() => {
    setEditingReminderId(null);
    setReminderDraft({});
  }, []);

  // Reminder dialog keyboard handling (ESC to close)
  useEffect(() => {
    if (!isAddReminderOpen && editingReminderId === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (editingReminderId !== null) {
          handleCancelEditReminder();
        } else {
          setIsAddReminderOpen(false);
          setReminderDraft({});
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isAddReminderOpen, editingReminderId, handleCancelEditReminder]);

  const handleDeleteReminder = async (reminderId: string) => {
    const target = reminders.find((r) => r.id === reminderId);
    await reminderStorage.delete(reminderId);
    cancelReminderAlarm(reminderId);
    setReminders(reminders.filter((r) => r.id !== reminderId));
    if (editingReminderId === reminderId) {
      setEditingReminderId(null);
      setReminderDraft({});
    }
    showToast(`Deleted reminder for ${target?.message || "role"}`);
  };

  const handleToggleDismiss = async (reminderId: string) => {
    const reminder = reminders.find((r) => r.id === reminderId);
    if (!reminder) return;
    const next = reminders.map((r) =>
      r.id === reminderId ? { ...r, dismissed: !r.dismissed } : r
    );
    await persistReminders(next);
    // Cancel alarm when dismissed, schedule when reopened
    if (reminder.dismissed) {
      scheduleReminderAlarm({ ...reminder, dismissed: false });
      showToast("Reminder reopened");
    } else {
      cancelReminderAlarm(reminderId);
      showToast("Reminder resolved");
    }
  };

  // ==========================================================================
  // Settings Handlers
  // ==========================================================================
  const handleSettingsChange = (key: keyof Settings, value: unknown) => {
    setSettingsPending((prev) => ({ ...prev, [key]: value }));
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const handleSaveSettings = async () => {
    await settingsStorage.set(settingsPending);
    const savedSettings = await settingsStorage.get();
    const leadChanged =
      (settingsPending.interviewReminderLeadMinutes ?? null) !== null;
    setSettingsPending({});
    showToast("Settings saved");

    // Re-time every job's interview reminders with the new lead time.
    // Jobs whose interviews have all already started are skipped so the
    // save never re-processes historical records.
    if (leadChanged) {
      const now = new Date();
      const targets = jobs.filter((job) =>
        hasUpcomingInterview(job.interviews, now),
      );
      if (targets.length) {
        try {
          const changed = await syncInterviewRemindersBatch({
            jobs: targets.map((job) => ({
              jobId: job.id,
              interviews: job.interviews || [],
            })),
            leadMinutes: savedSettings.interviewReminderLeadMinutes ?? 0,
            now,
          });
          if (changed) {
            setReminders(await reminderStorage.getAll());
          }
        } catch (err) {
          console.error(
            "[JobTracker] Failed to re-sync interview reminders:",
            err,
          );
        }
      }
    }
  };

  const handleResetSettings = async () => {
    await settingsStorage.reset();
    const defaults = await settingsStorage.get();
    setSettings(defaults);
    setSettingsPending({});
    showToast("Settings reset to defaults");
  };

  // ==========================================================================
  // Edit Mode Handlers (inside overlay)
  // ==========================================================================
  const handleToggleEditMode = () => {
    setIsEditMode((prev) => !prev);
  };

  const handleEditFormChange = useCallback(
    (field: string, value: string | JobSource | undefined) => {
      setEditForm((prev) => ({ ...prev, [field]: value }));
    },
    []
  );

  const handleSaveEditForm = async () => {
    if (!selectedJob) return;
    const today = formatTodayISO();

    // Follow-up and interview dates are already ISO datetime strings from
    // the DateTimePicker; appliedDate is a date-only string from DatePicker.
    const formWithTimestamps = {
      ...editForm,
      appliedDate: editForm.appliedDate ? new Date(editForm.appliedDate + "T00:00:00").toISOString() : undefined,
      followUpDate: editForm.followUpDate || undefined,
      interviewDate: editForm.interviewDate || undefined,
      ...prepareSalaryForStorage({
        salary: editForm.salaryRange || "",
        currency: editForm.currency,
      }),
    };

    const updated = jobs.map((job) =>
      job.id === selectedJob.id
        ? {
            ...job,
            ...formWithTimestamps,
            interviews: editInterviews,
            documents: editDocuments,
            tags: editTags,
            notes: readerNotes.trim(),
            snippet: readerSnippet.trim() || undefined,
            updatedDate: today,
          }
        : job
    );
    await persistJobs(updated);
    setIsEditMode(false);
    showToast("All changes saved");

    // Schedule follow-up / interview alarms for the saved job
    const savedJob = updated.find((j) => j.id === selectedJob!.id);
    if (savedJob) {
      scheduleJobAlarms(savedJob);
    }

    // Sync interview reminders (start-of-interview + advance reminder,
    // re-timed on edits and removed when an interview is deleted)
    try {
      await syncInterviewReminders({
        jobId: selectedJob.id,
        interviews: editInterviews,
        leadMinutes: settings.interviewReminderLeadMinutes ?? 30,
      });
    } catch (err) {
      console.error("[JobTracker] Failed to sync interview reminders:", err);
    }
    setReminders(await reminderStorage.getAll());
  };

  const handleCancelEditMode = () => {
    setIsEditMode(false);
  };

  // Interview Management
  const handleAddInterview = async () => {
    const title = addInterviewDraft.title;
    const date = addInterviewDraft.date;
    if (!title || !date) return;
    const newInterview: InterviewEvent = {
      id: `int-${Date.now()}`,
      title,
      date,
      durationMinutes: addInterviewDraft.durationMinutes,
      locationOrLink: addInterviewDraft.locationOrLink,
      interviewer: addInterviewDraft.interviewer,
      notes: addInterviewDraft.notes,
    };
    setEditInterviews((prev) => [...prev, newInterview]);
    setAddInterviewDraft({});
  };

  const handleEditInterview = (interview: InterviewEvent) => {
    setEditingInterviewId(interview.id);
    setEditInterviewDraft({
      title: interview.title,
      date: interview.date,
      durationMinutes: interview.durationMinutes,
      locationOrLink: interview.locationOrLink,
      interviewer: interview.interviewer,
      notes: interview.notes,
    });
  };

  const handleUpdateInterview = async () => {
    const title = editInterviewDraft.title;
    const date = editInterviewDraft.date;
    if (!editingInterviewId || !title || !date) return;
    setEditInterviews((prev) =>
      prev.map((int) =>
        int.id === editingInterviewId
          ? {
              ...int,
              title,
              date,
              durationMinutes: editInterviewDraft.durationMinutes,
              locationOrLink: editInterviewDraft.locationOrLink,
              interviewer: editInterviewDraft.interviewer,
              notes: editInterviewDraft.notes,
            }
          : int
      )
    );
    setEditingInterviewId(null);
    setEditInterviewDraft({});
  };

  const handleCancelInterviewEdit = () => {
    setEditingInterviewId(null);
    setEditInterviewDraft({});
  };

  const handleDeleteInterview = (interviewId: string) => {
    setEditInterviews((prev) => prev.filter((int) => int.id !== interviewId));
  };

  // Document Management
  const handleAddDocument = async () => {
    const type = editDocumentDraft.type;
    const label = editDocumentDraft.label ?? '';
    if (!type) return;
    const newDocument: JobDocument = {
      id: `doc-${Date.now()}`,
      type,
      label,
      url: editDocumentDraft.url,
      fileName: editDocumentDraft.fileName,
      addedAt: formatTodayISO(),
    };
    setEditDocuments((prev) => [...prev, newDocument]);
    setEditDocumentDraft(DOC_DEFAULT);
  };

  const handleEditDocument = (document: JobDocument) => {
    setEditingDocumentId(document.id);
    setEditDocumentDraft({
      type: document.type,
      label: document.label,
      url: document.url,
      fileName: document.fileName,
    });
  };

  const handleUpdateDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    const type = editDocumentDraft.type;
    const label = editDocumentDraft.label;
    if (!editingDocumentId || !type || !label) return;
    setEditDocuments((prev) =>
      prev.map((doc) =>
        doc.id === editingDocumentId
          ? {
              ...doc,
              type,
              label,
              url: editDocumentDraft.url,
              fileName: editDocumentDraft.fileName,
            }
          : doc
      )
    );
    setEditingDocumentId(null);
    setEditDocumentDraft(DOC_DEFAULT);
  };

  const handleCancelDocumentEdit = () => {
    setEditingDocumentId(null);
    setEditDocumentDraft(DOC_DEFAULT);
  };

  const handleDeleteDocument = (documentId: string) => {
    setEditDocuments((prev) => prev.filter((doc) => doc.id !== documentId));
  };

  // Tag Management
  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const tagInput = e.currentTarget.querySelector(
      'input[name="newTag"]'
    ) as HTMLInputElement;
    const tag = tagInput?.value.trim();
    if (tag && !editTags.includes(tag)) {
      setEditTags((prev) => [...prev, tag]);
      tagInput.value = "";
    }
  };

  const handleRemoveTag = (tag: string) => {
    setEditTags((prev) => prev.filter((t) => t !== tag));
  };

  const handleToggleChecklistItem = async (jobId: string, itemId: string) => {
    const updated = jobs.map((job) => {
      if (job.id !== jobId) return job;
      const nextList = (job.checklist || []).map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      );
      return { ...job, checklist: nextList };
    });
    await persistJobs(updated);
  };

  const handleAddChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob || !newCheckText.trim()) return;
    const newItem = {
      id: `chk-${Date.now()}`,
      jobId: selectedJob.id,
      text: newCheckText.trim(),
      done: false,
    };
    const updated = jobs.map((job) =>
      job.id === selectedJob.id
        ? { ...job, checklist: [...(job.checklist || []), newItem] }
        : job
    );
    setNewCheckText("");
    await persistJobs(updated);
  };

  const handleDeleteJob = async (jobId: string) => {
    const target = jobs.find((j) => j.id === jobId);
    const remaining = jobs.filter((j) => j.id !== jobId);
    await persistJobs(remaining);
    // Also delete any reminders associated with this job
    await reminderStorage.deleteByJobId(jobId);
    setConfirmDeleteId(null);
    if (selectedJobId === jobId) {
      setSelectedJobIdWithUrl(null);
    }
    showToast(`Deleted ${target?.company || "role"}`);
  };

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    sessionStorage.setItem("jt-theme", nextTheme);
    await chrome.storage.local.set({ theme: nextTheme, jt_theme: nextTheme });
    showToast(`Theme set to ${nextTheme}`);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), jobs },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `job-tracker-backup-${formatTodayISO()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Exported JSON backup");
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList: unknown = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.jobs)
          ? parsed.jobs
          : [];
      const importedList: JobApplication[] = Array.isArray(rawList)
        ? (rawList as JobApplication[])
        : [];
      if (importedList.length === 0) {
        showToast("No valid applications found in JSON file");
        return;
      }
      const existingIds = new Set(jobs.map((j) => j.id));
      const merged = [
        ...importedList.filter((item) => item.id && !existingIds.has(item.id)),
        ...jobs,
      ];
      await persistJobs(merged);
      showToast(`Imported ${merged.length - jobs.length} new roles`);
    } catch {
      showToast("Invalid JSON backup file");
    } finally {
      e.target.value = "";
    }
  };

  /* ========================================================================
     Derived Counts & Section Labels
     ======================================================================== */
  const interviewCount = useMemo(
    () => jobs.filter((j) => j.status === "interviewing").length,
    [jobs]
  );
  const activeCount = useMemo(
    () => jobs.filter((j) => j.status !== "rejected").length,
    [jobs]
  );
  const snippetJobs = useMemo(
    () => jobs.filter((j) => Boolean(j.snippet && j.snippet.trim())),
    [jobs]
  );

  const notificationItemCount = useMemo(() => {
    // Show all notifications (including dismissed and past) until explicitly deleted
    const reminderCount = reminders.length;
    const followupCount = jobs.filter(
      (j) => j.followUpDate && !Number.isNaN(new Date(j.followUpDate).getTime())
    ).length;
    const interviewCount = jobs.filter(
      (j) => j.interviewDate && !Number.isNaN(new Date(j.interviewDate).getTime())
    ).length;
    return reminderCount + followupCount + interviewCount;
  }, [reminders, jobs]);

  // Unified list of all notification-triggering items:
  // reminders from storage + jobs with followUpDate + jobs with interviewDate.
  // Grouped by company for the Notifications view.
  const notificationItemsByCompany = useMemo(() => {
    type NotificationEntry = {
      kind: "reminder" | "job-followup" | "job-interview";
      item: Reminder | JobApplication;
      job?: JobApplication;
    };
    const groups = new Map<string, NotificationEntry[]>();

    // Add reminders (including dismissed ones)
    for (const reminder of reminders) {
      const job = reminder.jobId ? jobs.find((j) => j.id === reminder.jobId) : undefined;
      const company = job?.company ?? "General";
      if (!groups.has(company)) groups.set(company, []);
      groups.get(company)!.push({
        kind: "reminder",
        item: reminder,
        job,
      });
    }

    // Add jobs with followUpDate (including past ones)
    for (const job of jobs) {
      if (!job.followUpDate || Number.isNaN(new Date(job.followUpDate).getTime()))
        continue;
      const company = job.company;
      if (!groups.has(company)) groups.set(company, []);
      groups.get(company)!.push({
        kind: "job-followup",
        item: job,
        job,
      });
    }

    // Add jobs with interviewDate (including past ones)
    for (const job of jobs) {
      if (!job.interviewDate || Number.isNaN(new Date(job.interviewDate).getTime()))
        continue;
      const company = job.company;
      if (!groups.has(company)) groups.set(company, []);
      groups.get(company)!.push({
        kind: "job-interview",
        item: job,
        job,
      });
    }

    // Sort each group by date (soonest first)
    for (const [, list] of groups) {
      list.sort((a, b) => {
        const aDate =
          a.kind === "reminder"
            ? new Date((a.item as Reminder).date).getTime()
            : a.kind === "job-followup"
              ? new Date((a.item as JobApplication).followUpDate!).getTime()
              : new Date((a.item as JobApplication).interviewDate!).getTime();
        const bDate =
          b.kind === "reminder"
            ? new Date((b.item as Reminder).date).getTime()
            : b.kind === "job-followup"
              ? new Date((b.item as JobApplication).followUpDate!).getTime()
              : new Date((b.item as JobApplication).interviewDate!).getTime();
        return aDate - bDate;
      });
    }

    // Sort groups: General last, others alphabetically
    return [...groups.entries()].sort((a, b) => {
      if (a[0] === "General") return 1;
      if (b[0] === "General") return -1;
      return a[0].localeCompare(b[0]);
    });
  }, [reminders, jobs]);

  const sectionTitles: Record<
    SidebarSection,
    { title: string; subtitle: string }
  > = {
    all: {
      title: "All Applications",
      subtitle: "Track every role, stage, and note in one editorial workspace",
    },
    interviews: {
      title: "Interviews",
      subtitle: "Active screening, technical, and founder conversations",
    },
    snippets: {
      title: "Saved Snippets",
      subtitle: "Highlighted requirements and quotes clipped from job postings",
    },
    reminders: {
      title: "Notifications",
      subtitle: "Follow-ups, interviews, and custom alerts — all notification triggers grouped by company",
    },
    settings: {
      title: "Settings & Theme",
      subtitle: "Appearance tokens, backups, and keyboard shortcuts",
    },
  };

  // Helper to get status label for display
  const statusLabel = (status: JobStatus): string => {
    return (
      STATUS_CONFIG[status]?.label ||
      status.charAt(0).toUpperCase() + status.slice(1)
    );
  };

  /* ========================================================================
     Sub-components
     ======================================================================== */

  /* ---- Settings Section (full settings handling) ---- */
  const renderSettingsSection = () => {
    const hasPendingChanges = Object.keys(settingsPending).length > 0;
    return (
      <div className="options-settings-wrap">
        <section className="settings-card">
          <div className="settings-card-title">Appearance & Color Theme</div>
          <div className="settings-card-desc">
            Choose between Crisp Editorial Daylight, Dark Slate, or automatic OS
            theme sync.
          </div>
          <div className="jt-segmented" style={{ maxWidth: "320px" }}>
            {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-selected={theme === mode}
                className={`jt-segmented-btn ${theme === mode ? "is-active" : ""}`}
                onClick={() => {
                  handleThemeChange(mode);
                  handleSettingsChange("theme", mode);
                }}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-title">Behavior</div>
          <div className="settings-card-desc">
            Defaults applied when new applications are captured.
          </div>
          <div className="jt-field-row">
            <section className="jt-field-row-label">
              <span>Auto-detect source from URL</span>
              <span className="jt-label-hint">Infer LinkedIn/Indeed/etc. from the posting URL</span>
            </section>
            <div style={{ display: "flex", gap: "4px" }}>
              <button
                type="button"
                role="button"
                aria-pressed={settings.autoDetectEnabled}
                className={`jt-btn jt-btn--sm ${
                  settings.autoDetectEnabled
                    ? "jt-btn--primary"
                    : "jt-btn--ghost"
                }`}
                onClick={() =>
                  handleSettingsChange("autoDetectEnabled", true)
                }
              >
                On
              </button>
              <button
                type="button"
                role="button"
                aria-pressed={!settings.autoDetectEnabled}
                className={`jt-btn jt-btn--sm ${
                  !settings.autoDetectEnabled
                    ? "jt-btn--primary"
                    : "jt-btn--ghost"
                }`}
                onClick={() =>
                  handleSettingsChange("autoDetectEnabled", false)
                }
              >
                Off
              </button>
            </div>
          </div>
          <div className="jt-field-row">
            <section className="jt-field-row-label">
              <span>Default follow-up reminder (days)</span>
              <span className="jt-label-hint">Days after applying to prompt a follow-up</span>
            </section>
            <div style={{ width: '80px' }}>
              <input
                type="number"
                className="jt-input"
                min="1"
                max="90"
                value={settings.reminderDefaultDays}
                onChange={(e) =>
                  handleSettingsChange(
                    "reminderDefaultDays",
                    parseInt(e.target.value) || 7
                  )
                }
              />
            </div>
          </div>
          <div className="jt-field-row">
            <section className="jt-field-row-label">
              <span>Compact view</span>
              <span className="jt-label-hint">Tigher rows in table & board views</span>
            </section>
            <div style={{ display: "flex", gap: "4px" }}>
              <button
                type="button"
                role="button"
                aria-pressed={settings.compactView}
                className={`jt-btn jt-btn--sm ${
                  settings.compactView ? "jt-btn--primary" : "jt-btn--ghost"
                }`}
                onClick={() => handleSettingsChange("compactView", true)}
              >
                On
              </button>
              <button
                type="button"
                role="button"
                aria-pressed={!settings.compactView}
                className={`jt-btn jt-btn--sm ${
                  !settings.compactView ? "jt-btn--primary" : "jt-btn--ghost"
                }`}
                onClick={() => handleSettingsChange("compactView", false)}
              >
                Off
              </button>
            </div>
          </div>
          <div className="jt-field-row">
            <section className="jt-field-row-label">
                <span>Show notifications</span>
                <span className="jt-label-hint">Browser reminders and toast alerts</span>
            </section>
            <div style={{ display: "flex", gap: "4px" }}>
              <button
                type="button"
                role="button"
                aria-pressed={settings.showNotifications}
                className={`jt-btn jt-btn--sm ${
                  settings.showNotifications
                    ? "jt-btn--primary"
                    : "jt-btn--ghost"
                }`}
                onClick={() =>
                  handleSettingsChange("showNotifications", true)
                }
              >
                On
              </button>
              <button
                type="button"
                role="button"
                aria-pressed={!settings.showNotifications}
                className={`jt-btn jt-btn--sm ${
                  !settings.showNotifications
                    ? "jt-btn--primary"
                    : "jt-btn--ghost"
                }`}
                onClick={() =>
                  handleSettingsChange("showNotifications", false)
                }
              >
                Off
              </button>
            </div>
          </div>
          <div className="jt-field-row">
            <section className="jt-field-row-label">
                <span>Interview advance reminder</span>
                <span className="jt-label-hint">
                  Minutes before an interview to also send an early alert
                  (0 turns the early alert off — the interview still notifies
                  when it starts)
                </span>
            </section>
            <input
              type="number"
              min={0}
              max={10080}
              step={5}
              className="jt-input"
              style={{ maxWidth: "96px" }}
              aria-label="Interview advance reminder in minutes"
              value={String(settings.interviewReminderLeadMinutes ?? 0)}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10);
                const safe = Number.isNaN(parsed)
                  ? 0
                  : Math.min(10080, Math.max(0, parsed));
                handleSettingsChange("interviewReminderLeadMinutes", safe);
              }}
            />
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-title">Local Data Backup (JSON)</div>
          <div className="settings-card-desc">
            All applications stay locally in{" "}
            <code className="jt-mono">chrome.storage.local</code>. Export a
            portable JSON backup or merge an existing archive anytime.
          </div>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="jt-btn jt-btn--primary jt-btn--sm"
              onClick={handleExportJson}
            >
              Export JSON Backup
            </button>
            <button
              type="button"
              className="jt-btn jt-btn--sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Import JSON Backup
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="jt-sr-only"
              onChange={handleImportJson}
            />
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-title">Keyboard Shortcuts</div>
          <div className="settings-card-desc">
            Speed up navigation without reaching for the mouse.
          </div>
          <div className="shortcut-grid">
            <span>Focus application search bar</span>
            <span>
              <kbd className="jt-kbd">⌘K</kbd> (Mac) /{" "}
              <kbd className="jt-kbd">Ctrl+K</kbd> (Windows/Linux)
            </span>
            <span>Open extension popup</span>
            <span>
              <kbd className="jt-kbd">⌥J</kbd> (Mac) /{" "}
              <kbd className="jt-kbd">Alt+J</kbd> (Windows/Linux)
            </span>
          </div>
        </section>

        <div
          style={{
            display: "flex",
            gap: "8px",
            justifyContent: "flex-start",
            marginTop: 8,
          }}
        >
          {hasPendingChanges && (
            <button
              type="button"
              className="jt-btn jt-btn--primary jt-btn--sm"
              onClick={handleSaveSettings}
              disabled={!hasPendingChanges}
            >
              Save Changes
            </button>
          )}
          <button
            type="button"
            className="jt-btn jt-btn--ghost jt-btn--sm"
            onClick={handleResetSettings}
          >
            Reset to Defaults
          </button>
        </div>
      </div>
    );
  };

  /* ========================================================================
     Render
     ======================================================================== */
  return (
    <div className={`options-shell ${settings.compactView ? "is-compact" : ""}`}>
      {/* ====================================================================
          1. Persistent Left Navigation Sidebar (fixed)
          ==================================================================== */}
      <aside className="options-sidebar" aria-label="Workspace Navigation">
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <div className="sidebar-brand-left">
              <BrandIcon size={32} />
              <span className="sidebar-brand-title">Job Tracker</span>
            </div>
            <button
              type="button"
              className="jt-btn jt-btn--ghost jt-btn--icon"
              title="Toggle light/dark theme"
              aria-label="Toggle theme"
              onClick={() =>
                handleThemeChange(theme === "dark" ? "light" : "dark")
              }
            >
              {theme === "dark" ? (
                <Sun size={16} strokeWidth={2} />
              ) : (
                <Moon size={16} strokeWidth={2} />
              )}
            </button>
          </div>

          <nav className="sidebar-nav">
            <div className="sidebar-section-label">Workspace</div>

            <button
              type="button"
              className={`sidebar-nav-item ${activeNav === "all" ? "is-active" : ""}`}
              onClick={() => setActiveNav("all")}
            >
              <span className="sidebar-nav-label">
                <span className="sidebar-nav-icon">
                  <Layout size={18} strokeWidth={2} />
                </span>
                <span>All Applications</span>
              </span>
              <span className="sidebar-nav-count">{jobs.length}</span>
            </button>

            <button
              type="button"
              className={`sidebar-nav-item ${activeNav === "interviews" ? "is-active" : ""}`}
              onClick={() => setActiveNav("interviews")}
            >
              <span className="sidebar-nav-label">
                <span className="sidebar-nav-icon">
                  <Calendar size={18} strokeWidth={2} />
                </span>
                <span>Interviews</span>
              </span>
              <span className="sidebar-nav-count">{interviewCount}</span>
            </button>

            <button
              type="button"
              className={`sidebar-nav-item ${activeNav === "snippets" ? "is-active" : ""}`}
              onClick={() => setActiveNav("snippets")}
            >
              <span className="sidebar-nav-label">
                <span className="sidebar-nav-icon">
                  <Quote size={18} strokeWidth={2} />
                </span>
                <span>Saved Snippets</span>
              </span>
              <span className="sidebar-nav-count">{snippetJobs.length}</span>
            </button>

            <button
              type="button"
              className={`sidebar-nav-item ${activeNav === "reminders" ? "is-active" : ""}`}
              onClick={() => setActiveNav("reminders")}
            >
              <span className="sidebar-nav-label">
                <span className="sidebar-nav-icon">
                  <Clock size={18} strokeWidth={2} />
                </span>
                <span>Notifications</span>
              </span>
              <span className="sidebar-nav-count">{notificationItemCount}</span>
            </button>

            <button
              type="button"
              className={`sidebar-nav-item ${activeNav === "settings" ? "is-active" : ""}`}
              onClick={() => setActiveNav("settings")}
            >
              <span className="sidebar-nav-label">
                <span className="sidebar-nav-icon">
                  <Gear size={18} strokeWidth={2} />
                </span>
                <span>Settings & Theme</span>
              </span>
            </button>
          </nav>
        </div>

<div>

        {/* Support Button */}
        <div className="sidebar-support-wrap">
          <button
            type="button"
            className="jt-btn jt-btn--slate jt-btn--full"
            onClick={() => {
              window.open(
                "https://buymeacoffee.com/deityhub",
                "_blank",
                "noopener,noreferrer"
              );
            }}
            aria-label="Buy me a coffee"
          >
            <span>☕</span>
            <span>Buy me a coffee</span>
          </button>
        </div>

        {/* Bottom Pipeline Snapshot */}
        <div className="sidebar-footer">
          <div className="sidebar-section-label">Pipeline Snapshot</div>
          <div className="sidebar-stats-grid">
            <div className="sidebar-stat-card">
              <div className="sidebar-stat-val">{jobs.length}</div>
              <div className="sidebar-stat-lbl">Total Tracked</div>
            </div>
            <div className="sidebar-stat-card">
              <div className="sidebar-stat-val sidebar-stat-val--accent">
                {activeCount}
              </div>
              <div className="sidebar-stat-lbl">Active Roles</div>
            </div>
          </div>
        </div>
</div>
      </aside>

      {/* ====================================================================
          2. Center Main Workspace Pane (header sticky, content scrolls)
          ==================================================================== */}
      <main className="options-main">
        {/* Sticky Topbar */}
        <header className="options-topbar">
          <div className="options-title-block">
            <h1 className="options-heading">
              {sectionTitles[activeNav].title}
            </h1>
            <span className="options-subtitle">
              {sectionTitles[activeNav].subtitle}
            </span>
          </div>

          <div className="options-toolbar">
            {(activeNav === "all" || activeNav === "interviews") && (
              <>
                <div className="jt-search-wrap options-search-box">
                  <span className="jt-search-icon" aria-hidden="true">
                    <Search size={16} strokeWidth={2} />
                  </span>
                  <input
                    ref={searchInputRef}
                    type="search"
                    className="jt-input"
                    placeholder="Search company, role, notes..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <kbd className="jt-kbd jt-search-kbd">⌘K</kbd>
                </div>

                <div
                  className="jt-segmented options-view-switch"
                  role="tablist"
                  aria-label="Layout Mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={layoutMode === "table"}
                    className={`jt-segmented-btn ${layoutMode === "table" ? "is-active" : ""}`}
                    onClick={() => setLayoutMode("table")}
                  >
                    Table
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={layoutMode === "board"}
                    className={`jt-segmented-btn ${layoutMode === "board" ? "is-active" : ""}`}
                    onClick={() => setLayoutMode("board")}
                  >
                    Board
                  </button>
                </div>

                <button
                  type="button"
                  className="jt-btn jt-btn--primary jt-btn--sm"
                  onClick={() => setIsAddOpen((prev) => !prev)}
                >
                  {isAddOpen ? "Close" : "+ Add Role"}
                </button>
              </>
            )}

            {activeNav === "reminders" && (
              <>
                <button
                  type="button"
                  className="jt-btn jt-btn--primary jt-btn--sm"
                  onClick={() => setIsAddReminderOpen((prev) => !prev)}
                >
                  {isAddReminderOpen ? "Close" : "+ New Reminder"}
                </button>
                <button
                  type="button"
                  className="jt-btn jt-btn--ghost jt-btn--sm"
                  onClick={() => setExpandedGroups(new Set())}
                >
                  {expandedGroups.size === notificationItemsByCompany.length
                    ? "Collapse All"
                    : "Expand All"}
                </button>
              </>
            )}
          </div>
        </header>

        {/* Scrollable workspace content area */}
        <div className="options-content">
          {/* Inline "+ Add Role" Composer */}
          {isAddOpen && (activeNav === "all" || activeNav === "interviews") && (
            <form className="options-add-drawer" onSubmit={handleAddManualJob}>
              <div className="options-add-grid">
                <div className="jt-field">
                  <label className="jt-label" htmlFor="opt-add-title">
                    Role Title
                  </label>
                  <input
                    id="opt-add-title"
                    className="jt-input"
                    placeholder="Staff Full-Stack Engineer"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="jt-field">
                  <label className="jt-label" htmlFor="opt-add-company">
                    Company
                  </label>
                  <input
                    id="opt-add-company"
                    className="jt-input"
                    placeholder="Scento"
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    required
                  />
                </div>
                <div className="jt-field">
                  <label className="jt-label" htmlFor="opt-add-salary">
                    Salary
                  </label>
                  <input
                    id="opt-add-salary"
                    className="jt-input"
                    placeholder="€140k – €185k"
                    value={newSalary}
                    onChange={(e) => setNewSalary(e.target.value)}
                  />
                </div>
                <div className="jt-field">
                  <label className="jt-label" htmlFor="opt-add-currency">
                    Currency
                  </label>
                  <select
                    id="opt-add-currency"
                    className="jt-select"
                    value={newCurrency}
                    onChange={(e) => setNewCurrency(e.target.value as Currency)}
                  >
                    {SUPPORTED_CURRENCIES.map((cur) => (
                      <option key={cur} value={cur}>
                        {CURRENCY_LABELS[cur]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="jt-field">
                  <label className="jt-label" htmlFor="opt-add-url">
                    Posting URL
                  </label>
                  <input
                    id="opt-add-url"
                    type="url"
                    className="jt-input jt-input--mono"
                    placeholder="https://..."
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                  />
                </div>
                <button type="submit" className="jt-btn jt-btn--primary">
                  Save Role
                </button>
              </div>
            </form>
          )}

          {/* Filter Bar (All & Interviews Views) */}
          {(activeNav === "all" || activeNav === "interviews") && (
            <div className="options-filter-bar">
              <div className="options-filter-chips">
                {(["All", ...STATUS_ORDER] as const).map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    aria-pressed={statusFilter === stage}
                    className={`jt-filter-chip ${statusFilter === stage ? "is-active" : ""}`}
                    onClick={() => setStatusFilter(stage as JobStatus)}
                  >
                    {statusLabel(stage as JobStatus)}
                  </button>
                ))}
              </div>

              <div className="options-result-meta">
                <span>
                  Showing <strong>{filteredJobs.length}</strong>{" "}
                  {filteredJobs.length === 1 ? "role" : "roles"}
                </span>
              </div>
            </div>
          )}

          {/* VIEW 1: All Applications / Interviews (Table or Kanban Board) */}
          {(activeNav === "all" || activeNav === "interviews") && (
            <>
              {filteredJobs.length === 0 ? (
                <div className="jt-empty-state">
                  <div className="jt-empty-title">
                    No matching job applications
                  </div>
                  <div className="jt-empty-desc">
                    Capture roles directly from LinkedIn, Wellfound, or
                    Greenhouse using the toolbar icon or floating page pill, or
                    click <strong>+ Add Role</strong> above.
                  </div>
                  {searchQuery && (
                    <button
                      type="button"
                      className="jt-btn jt-btn--sm"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("All");
                      }}
                    >
                      Clear Search & Filters
                    </button>
                  )}
                </div>
              ) : layoutMode === "table" ? (
                <div className="options-table-wrap">
                  <table className="jt-table">
                    <thead>
                      <tr>
                        <th onClick={() => handleSort("company")}>
                          <span className="sort-label">
                            Company{" "}
                            {sortField === "company"
                              ? sortAsc
                                ? <SortAscIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                                : <SortDescIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                              : null}
                          </span>
                        </th>
                        <th onClick={() => handleSort("position")}>
                          <span className="sort-label">
                            Role{" "}
                            {sortField === "position"
                              ? sortAsc
                                ? <SortAscIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                                : <SortDescIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                              : null}
                          </span>
                        </th>
                        <th onClick={() => handleSort("status")}>
                          <span className="sort-label">
                            Stage{" "}
                            {sortField === "status"
                              ? sortAsc
                                ? <SortAscIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                                : <SortDescIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                              : null}
                          </span>
                        </th>
                        <th onClick={() => handleSort("appliedDate")}>
                          <span className="sort-label">
                            Date Saved{" "}
                            {sortField === "appliedDate"
                              ? sortAsc
                                ? <SortAscIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                                : <SortDescIcon size={12} strokeWidth={1.5} className="sort-icon-active" />
                              : null}
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredJobs.map((job) => (
                        <tr
                          key={job.id}
                          className={
                            job.id === selectedJobId ? "is-selected" : ""
                          }
                          onClick={() => setSelectedJobIdWithUrl(job.id)}
                        >
                          <td>
                            <div className="table-company-cell">
                              <span className="jt-avatar">
                                {job.company.charAt(0)}
                              </span>
                              <span>{job.company}</span>
                            </div>
                          </td>
                          <td>
                            <div className="table-role-title">
                              {job.position}
                            </div>
                            {job.salaryRange && (
                              <div className="table-role-sub">
                                {job.salaryRange}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="jt-pill" data-status={job.status}>
                              <span className="jt-pill-dot" />
                              {statusLabel(job.status)}
                            </span>
                          </td>
                          <td
                            className="jt-mono"
                            style={{
                              fontSize: "12px",
                              color: "var(--text-muted)",
                            }}
                          >
                            {formatDate(job.appliedDate)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="options-board-wrap">
                  {STATUS_ORDER.map((stage) => {
                    const stageJobs = filteredJobs.filter(
                      (j) => j.status === stage
                    );
                    return (
                      <section
                        key={stage}
                        className={`board-column ${dragOverStage === stage ? "is-drag-over" : ""}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setDragOverStage(stage);
                        }}
                        onDragLeave={() => setDragOverStage(null)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragOverStage(null);
                          if (draggedJobId) {
                            void handleStageChange(draggedJobId, stage);
                            setDraggedJobId(null);
                          }
                        }}
                      >
                        <div className="board-column-header">
                          <span className="jt-pill" data-status={stage}>
                            <span className="jt-pill-dot" />
                            {statusLabel(stage)}
                          </span>
                          <span className="board-column-count">
                            {stageJobs.length}
                          </span>
                        </div>

                        {stageJobs.map((job) => (
                          <article
                            key={job.id}
                            draggable
                            onDragStart={() => setDraggedJobId(job.id)}
                            onDragEnd={() => {
                              setDraggedJobId(null);
                              setDragOverStage(null);
                            }}
                            className={`board-card ${job.id === selectedJobId ? "is-selected" : ""}`}
                            onClick={() => setSelectedJobIdWithUrl(job.id)}
                          >
                            <div className="board-card-company">
                              <span>{job.company}</span>
                            </div>
                            <div className="board-card-title">
                              {job.position}
                            </div>
                            <div className="board-card-meta">
                              <span>{job.salaryRange || "—"}</span>
                              <span>{formatDate(job.appliedDate)}</span>
                            </div>
                          </article>
                        ))}
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* VIEW 2: Saved Snippets */}
          {activeNav === "snippets" && (
            <div className="options-snippets-list">
              {snippetJobs.length === 0 ? (
                <div className="jt-empty-state">
                  <div className="jt-empty-title">
                    No highlighted snippets yet
                  </div>
                  <div className="jt-empty-desc">
                    Highlight text on any job posting before clicking the
                    floating pill or right-click menu to save key requirements
                    here.
                  </div>
                </div>
              ) : (
                snippetJobs.map((job) => (
                  <article
                    key={job.id}
                    className={`snippet-card ${job.id === selectedJobId ? "is-selected" : ""}`}
                    onClick={() => setSelectedJobIdWithUrl(job.id)}
                  >
                    <div className="snippet-card-top">
                      <div>
                        <strong>{job.company}</strong> — {job.position}
                      </div>
                      <span className="jt-pill" data-status={job.status}>
                        <span className="jt-pill-dot" />
                        {statusLabel(job.status)}
                      </span>
                    </div>
                    <blockquote
                      className="jt-snippet-quote"
                      style={{ margin: 0 }}
                    >
                      “{job.snippet}”
                    </blockquote>
                  </article>
                ))
              )}
            </div>
          )}

          {/* VIEW 4: Notifications */}
          {activeNav === "reminders" && (
            <div className="options-reminders-list">
              {notificationItemCount === 0 ? (
                <div className="jt-empty-state">
                  <div className="jt-empty-title">No notifications yet</div>
                  <div className="jt-empty-desc">
                    Set a follow-up date, interview date, or create a custom
                    reminder to receive browser notifications when the time
                    arrives.
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="jt-btn jt-btn--primary jt-btn--sm"
                      onClick={() => setIsAddReminderOpen(true)}
                    >
                      Create Reminder
                    </button>
                    <button
                      type="button"
                      className="jt-btn jt-btn--ghost jt-btn--sm"
                      onClick={handleTestNotification}
                    >
                      Test Notification
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Add / Edit Reminder Modal Dialog */}
                  {isAddReminderOpen || editingReminderId !== null ? (
                    createPortal(
                      <>
                      <div
                        className="reminder-dialog-backdrop is-open"
                        onClick={() => {
                          if (editingReminderId !== null) {
                            handleCancelEditReminder();
                          } else {
                            setIsAddReminderOpen(false);
                            setReminderDraft({});
                          }
                        }}
                        role="presentation"
                      />
                      <aside
                        className="reminder-dialog-panel"
                        id="reminder-dialog-panel"
                        aria-modal="true"
                        aria-labelledby="reminder-dialog-title"
                      >
                        <div className="reminder-dialog-header">
                          <span className="reminder-dialog-title" id="reminder-dialog-title">
                            {editingReminderId ? "Edit Reminder" : "Create Reminder"}
                          </span>
                          <button
                            type="button"
                            className="reminder-dialog-close"
                            title="Close (Esc)"
                            aria-label="Close reminder dialog"
                            onClick={() => {
                              if (editingReminderId !== null) {
                                handleCancelEditReminder();
                              } else {
                                setIsAddReminderOpen(false);
                                setReminderDraft({});
                              }
                            }}
                          >
                            <XIcon size={16} strokeWidth={2} />
                          </button>
                        </div>
                        <form
                          className="reminder-dialog-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (editingReminderId) {
                              handleSaveEditReminder();
                            } else {
                              handleCreateReminder(e);
                            }
                          }}
                        >
                          <div className="reminder-dialog-body">
                            <div className="jt-field">
                              <label className="jt-label" htmlFor="jt-reminder-job">
                                Linked Job
                              </label>
                              <select
                                id="jt-reminder-job"
                                className="jt-select"
                                value={
                                  (editingReminderId
                                    ? reminders.find((r) => r.id === editingReminderId)
                                    ?.jobId
                                    : reminderDraft.jobId) ?? ""
                                }
                                onChange={(e) =>
                                  setReminderDraft((prev) => ({
                                    ...prev,
                                    jobId: e.target.value || undefined,
                                  }))
                                }
                              >
                                <option value="">General (no linked job)</option>
                                {jobs
                                  .slice()
                                  .sort((a, b) =>
                                    a.company.localeCompare(b.company)
                                  )
                                  .map((job) => (
                                    <option key={job.id} value={job.id}>
                                      {job.company} — {job.position}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div className="jt-field">
                              <label className="jt-label" htmlFor="jt-reminder-type">
                                Type
                              </label>
                              <select
                                id="jt-reminder-type"
                                className="jt-select"
                                value={
                                  (editingReminderId
                                    ? reminders.find((r) => r.id === editingReminderId)
                                    ?.type
                                    : reminderDraft.type) || "followup"
                                }
                                onChange={(e) =>
                                  setReminderDraft((prev) => ({
                                    ...prev,
                                    type: e.target.value as Reminder["type"],
                                  }))
                                }
                              >
                                <option value="followup">Follow-up</option>
                                <option value="interview">Interview</option>
                                <option value="custom">Custom</option>
                              </select>
                            </div>
                            <div className="jt-field">
                              <label className="jt-label" htmlFor="jt-reminder-message">
                                Message
                              </label>
                              <input
                                id="jt-reminder-message"
                                ref={reminderDialogInputRef}
                                className="jt-input"
                                placeholder="e.g. Follow up after screening call"
                                value={
                                  (editingReminderId
                                    ? reminders.find((r) => r.id === editingReminderId)
                                    ?.message
                                    : reminderDraft.message) || ""
                                }
                                onChange={(e) =>
                                  setReminderDraft((prev) => ({
                                    ...prev,
                                    message: e.target.value,
                                  }))
                                }
                                autoFocus
                              />
                            </div>
                            <div className="jt-field">
                              <label className="jt-label" htmlFor="jt-reminder-date">
                                Date & Time
                              </label>
                              <DateTimePicker
                                id="jt-reminder-date"
                                value={
                                  (editingReminderId
                                    ? reminders.find((r) => r.id === editingReminderId)
                                    ?.date
                                    : reminderDraft.date) || undefined
                                }
                                onChange={(value) =>
                                  setReminderDraft((prev) => ({
                                    ...prev,
                                    date: value,
                                  }))
                                }
                                placeholder="Select date & time"
                              />
                            </div>
                          </div>
                          <div className="reminder-dialog-footer">
                            <button
                              type="submit"
                              className="jt-btn jt-btn--primary"
                            >
                              {editingReminderId ? "Save Changes" : "Create Reminder"}
                            </button>
                            <button
                              type="button"
                              className="jt-btn jt-btn--ghost"
                              onClick={() => {
                                if (editingReminderId !== null) {
                                  handleCancelEditReminder();
                                } else {
                                  setIsAddReminderOpen(false);
                                  setReminderDraft({});
                                }
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      </aside>
                    </>,
                    document.body,
                  )
                  ) : null}

                  <div className="jt-reminder-groups">
                    {notificationItemsByCompany.map(([company, group]) => {
                      const isExpanded = expandedGroups.has(company);
                      const pendingCount = group.filter(
                        (n) =>
                          n.kind === "reminder"
                            ? !(n.item as Reminder).dismissed
                            : true
                      ).length;
                      return (
                        <section
                          key={company}
                          className="jt-reminder-group"
                        >
                          <div
                            className="jt-reminder-group-header"
                            onClick={() => handleToggleReminderGroup(company)}
                            role="button"
                            tabIndex={0}
                            aria-expanded={isExpanded}
                            aria-label={`${company} notifications (${pendingCount} pending)`}
                          >
                            <div className="jt-reminder-group-title">
                              {isExpanded ? (
                                <ChevronUp size={16} strokeWidth={2} />
                              ) : (
                                <ChevronDown size={16} strokeWidth={2} />
                              )}
                              <span>{company}</span>
                            </div>
                            <div className="jt-reminder-group-meta">
                              <span className="jt-reminder-count">
                                {group.length} notification{
                                  group.length === 1 ? "" : "s"
                                }
                              </span>
                              {pendingCount > 0 && (
                                <span className="jt-reminder-count jt-reminder-count--pending">
                                  {pendingCount} pending
                                </span>
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="jt-reminder-group-body">
                              {group.map((notification) => {
                                const { kind, item, job } = notification;
                                const isReminder = kind === "reminder";
                                const reminder = isReminder ? (item as Reminder) : null;
                                const jobApp =
                                  kind === "job-followup" ||
                                  kind === "job-interview"
                                    ? (item as JobApplication)
                                    : null;
                                const isEditing =
                                  editingReminderId === reminder?.id;
                                const dateString =
                                  kind === "reminder"
                                    ? reminder!.date
                                    : kind === "job-followup"
                                      ? jobApp!.followUpDate!
                                      : jobApp!.interviewDate!;
                                const isOverdueDate = isOverdueUtil(dateString);
                                const isDueSoonDate = isDueSoonUtil(dateString);
                                const isResolved =
                                  isReminder && reminder!.dismissed;
                                const notificationId =
                                  kind === "reminder"
                                    ? `reminder-${reminder!.id}`
                                    : kind === "job-followup"
                                      ? `followup-${jobApp!.id}`
                                      : `interview-${jobApp!.id}`;

                                return (
                                  <article
                                    key={notificationId}
                                    className={`jt-reminder-item ${
                                      isResolved ? "is-resolved" : ""
                                    } ${isEditing ? "is-editing" : ""}`}
                                  >
                                    {isEditing && reminder ? (
                                      <div className="jt-reminder-edit">
                                        <div className="jt-field">
                                          <label className="jt-label">
                                            Message
                                          </label>
                                          <input
                                            className="jt-input"
                                            value={reminderDraft.message || ""}
                                            onChange={(e) =>
                                              setReminderDraft((prev) => ({
                                                ...prev,
                                                message: e.target.value,
                                              }))
                                            }
                                          />
                                        </div>
                                        <div className="jt-field">
                                          <label className="jt-label">
                                            Date & Time
                                          </label>
                                          <DateTimePicker
                                            value={
                                              reminderDraft.date || undefined
                                            }
                                            onChange={(value) =>
                                              setReminderDraft((prev) => ({
                                                ...prev,
                                                date: value,
                                              }))
                                            }
                                          />
                                        </div>
                                        <div className="jt-reminder-edit-actions">
                                          <button
                                            type="button"
                                            className="jt-btn jt-btn--primary jt-btn--sm"
                                            onClick={handleSaveEditReminder}
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            className="jt-btn jt-btn--ghost jt-btn--sm"
                                            onClick={handleCancelEditReminder}
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <>
                                        <div className="jt-reminder-content">
                                          <div className="jt-reminder-message">
                                            {isReminder
                                              ? reminder!.message
                                              : kind === "job-followup"
                                                ? `Follow up: ${jobApp!.position}`
                                                : `Interview: ${jobApp!.position}`}
                                          </div>
                                          <div className="jt-reminder-meta">
                                            <span className="jt-reminder-type">
                                              {isReminder
                                                ? reminder!.type.charAt(0).toUpperCase() +
                                                  reminder!.type.slice(1)
                                                : kind === "job-followup"
                                                  ? "Follow-up"
                                                  : "Interview"}
                                            </span>
                                            <span className="jt-reminder-date">
                                              {formatDateTime(dateString)}
                                            </span>
                                            {job && (
                                              <span className="jt-reminder-job">
                                                {job.position}
                                              </span>
                                            )}
                                          </div>
                                          <div className="jt-reminder-status">
                                            {isResolved ? (
                                              <span
                                                className="jt-reminder-badge jt-reminder-badge--resolved"
                                              >
                                                <CheckCircle size={12} strokeWidth={2} />
                                                Resolved
                                              </span>
                                            ) : (
                                              <>
                                                {isOverdueDate ? (
                                                  <span
                                                    className="jt-reminder-badge jt-reminder-badge--overdue"
                                                  >
                                                    Overdue
                                                  </span>
                                                ) : isDueSoonDate ? (
                                                  <span
                                                    className="jt-reminder-badge jt-reminder-badge--due"
                                                  >
                                                    Due soon
                                                  </span>
                                                ) : (
                                                  <span
                                                    className="jt-reminder-badge jt-reminder-badge--upcoming"
                                                  >
                                                    Upcoming
                                                  </span>
                                                )}
                                              </>
                                            )}
                                          </div>
                                        </div>
                                        <div className="jt-reminder-actions">
                                          {isReminder ? (
                                            <>
                                              <button
                                                type="button"
                                                className={`jt-btn jt-btn--ghost jt-btn--sm ${
                                                  reminder!.dismissed
                                                    ? "jt-btn--primary"
                                                    : "jt-btn--danger"
                                                }`}
                                                onClick={() =>
                                                  handleToggleDismiss(reminder!.id)
                                                }
                                              >
                                                {reminder!.dismissed
                                                  ? "Reopen"
                                                  : "Resolve"}
                                              </button>
                                              <button
                                                type="button"
                                                className="jt-btn jt-btn--ghost jt-btn--sm"
                                                onClick={() =>
                                                  handleEditReminder(reminder!)
                                                }
                                              >
                                                <EditIcon size={14} strokeWidth={2} />
                                              </button>
                                              <button
                                                type="button"
                                                className="jt-btn jt-btn--ghost jt-btn--sm"
                                                onClick={() =>
                                                  handleDeleteReminder(reminder!.id)
                                                }
                                              >
                                                <TrashIcon size={14} strokeWidth={2} />
                                              </button>
                                              {job?.id && (
                                                <button
                                                  type="button"
                                                  className="jt-btn jt-btn--ghost jt-btn--sm"
                                                  onClick={() =>
                                                    setSelectedJobIdWithUrl(
                                                      job.id
                                                    )
                                                  }
                                                >
                                                  Open Job
                                                </button>
                                              )}
                                            </>
                                          ) : (
                                            <>
                                              <button
                                                type="button"
                                                className="jt-btn jt-btn--danger jt-btn--sm"
                                                onClick={() => {
                                                  // Clear the date to dismiss the notification trigger
                                                  const updatedJobs = jobs.map((j) =>
                                                    j.id === jobApp!.id
                                                      ? {
                                                          ...j,
                                                          ...(kind === "job-followup"
                                                            ? {
                                                                followUpDate: undefined,
                                                              }
                                                            : {
                                                                interviewDate: undefined,
                                                              }),
                                                      }
                                                    : j
                                                  );
                                                  void persistJobs(updatedJobs);
                                                  scheduleJobAlarms(
                                                    updatedJobs.find(
                                                      (j) => j.id === jobApp!.id
                                                    )!
                                                  );
                                                  showToast(
                                                    `${
                                                      kind === "job-followup"
                                                        ? "Follow-up"
                                                        : "Interview"
                                                    } notification dismissed`
                                                  );
                                                }}
                                              >
                                                Dismiss
                                              </button>
                                              {jobApp?.id && (
                                                <button
                                                  type="button"
                                                  className="jt-btn jt-btn--ghost jt-btn--sm"
                                                  onClick={() =>
                                                    setSelectedJobIdWithUrl(
                                                      jobApp.id
                                                    )
                                                  }
                                                >
                                                  Open Job
                                                </button>
                                              )}
                                            </>
                                          )}
                                        </div>
                                      </>
                                    )}
                                  </article>
                                );
                              })}
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* VIEW 3: Settings & Theme */}
          {activeNav === "settings" && renderSettingsSection()}
        </div>
      </main>

      {/* ====================================================================
          3. Job Detail Overlay (side panel — does not compress board/table)
          ==================================================================== */}
      {selectedJob && (
        <>
          <div
            className={`job-detail-backdrop ${selectedJob ? "is-open" : ""}`}
            role="presentation"
            onClick={() => closeOverlay()}
          />
          <aside
            className="job-detail-panel"
            aria-label="Application Details and Notes"
          >
            <div className="job-detail-panel-header">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  justifyContent: "flex-end",
                }}
              >
                {isEditMode ? (
                  <>
                    <button
                      type="button"
                      className="jt-btn jt-btn--primary jt-btn--sm"
                      onClick={handleSaveEditForm}
                    >
                      Save All
                    </button>
                    <button
                      type="button"
                      className="jt-btn jt-btn--ghost jt-btn--sm"
                      onClick={handleCancelEditMode}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="jt-btn jt-btn--ghost"
                      title="Edit all fields"
                      aria-label="Enter edit mode"
                      onClick={handleToggleEditMode}
                    >
                      <EditIcon size={14} strokeWidth={2} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="job-detail-close-btn"
                  title="Close detail overlay (Esc)"
                  aria-label="Close details overlay"
                  onClick={() => closeOverlay()}
                >
                  <XIcon size={16} strokeWidth={2} />
                </button>
              </div>

              <div style={{ minWidth: 0 }}>
                {isEditMode ? (
                  <>
                    <div className="jt-field" style={{ marginBottom: "8px" }}>
                      <label className="jt-label" htmlFor="jt-edit-company">
                        Company
                      </label>
                      <input
                        id="jt-edit-company"
                        className="jt-input"
                        value={editForm.company || selectedJob.company}
                        onChange={(e) =>
                          handleEditFormChange("company", e.target.value)
                        }
                      />
                    </div>
                    <div className="jt-field" style={{ marginBottom: "8px" }}>
                      <label className="jt-label" htmlFor="jt-edit-position">
                        Role Title
                      </label>
                      <input
                        id="jt-edit-position"
                        className="jt-input"
                        value={editForm.position || selectedJob.position}
                        onChange={(e) =>
                          handleEditFormChange("position", e.target.value)
                        }
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="reader-company-eyebrow">
                      {selectedJob.company}
                    </div>
                    <h2 className="reader-role-title">
                      {selectedJob.position}
                    </h2>
                  </>
                )}
                <div className="reader-links-row">
                  <a
                    href={
                      isEditMode
                        ? editForm.url || selectedJob.url
                        : selectedJob.url
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open original posting ↗
                  </a>
                  {(isEditMode
                    ? editForm.salaryRange
                    : selectedJob.salaryRange) && (
                    <span
                      className="jt-mono"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {formatSalary(
                        isEditMode ? editForm.salaryRange : selectedJob.salaryRange,
                        isEditMode ? editForm.currency : selectedJob.currency
                      )}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="job-detail-panel-body">
              {isEditMode ? (
                <form onSubmit={handleSaveEditForm}>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "12px",
                    }}
                  >
                    {/* Core Fields Grid */}
                    <div className="options-edit-grid">
                      <div className="jt-field">
                        <label className="jt-label" htmlFor="jt-edit-location">
                          Location
                        </label>
                        <input
                          id="jt-edit-location"
                          className="jt-input"
                          placeholder="City, Country / Remote"
                          value={editForm.location || ""}
                          onChange={(e) =>
                            handleEditFormChange("location", e.target.value)
                          }
                        />
                      </div>
                      <div className="jt-field">
                        <label className="jt-label" htmlFor="jt-edit-source">
                          Source
                        </label>
                        <select
                          id="jt-edit-source"
                          className="jt-select"
                          value={editForm.source || "manual"}
                          onChange={(e) =>
                            handleEditFormChange(
                              "source",
                              e.target.value as JobSource
                            )
                          }
                        >
                          {Object.entries(SOURCE_CONFIG).map(
                            ([key, config]) => (
                              <option key={key} value={key}>
                                {config.label}
                              </option>
                            )
                          )}
                        </select>
                      </div>
                      <div className="jt-field">
                        <DatePicker
                          id="jt-edit-appliedDate"
                          value={editForm.appliedDate || ""}
                          onChange={(v) =>
                            handleEditFormChange("appliedDate", v)
                          }
                          label="Applied Date"
                          placeholder="Select a date"
                        />
                      </div>
                      <div className="jt-field">
                        <label
                          className="jt-label"
                          htmlFor="jt-edit-salaryRange"
                        >
                          Salary Range
                        </label>
                        <input
                          id="jt-edit-salaryRange"
                          className="jt-input"
                          placeholder="€140k – €185k"
                          value={editForm.salaryRange || ""}
                          onChange={(e) =>
                            handleEditFormChange("salaryRange", e.target.value)
                          }
                        />
                      </div>
                      <div className="jt-field">
                        <label className="jt-label" htmlFor="jt-edit-currency">
                          Currency
                        </label>
                        <select
                          id="jt-edit-currency"
                          className="jt-select"
                          value={editForm.currency || "other"}
                          onChange={(e) =>
                            handleEditFormChange(
                              "currency",
                              e.target.value as Currency | undefined
                            )
                          }
                        >
                          {SUPPORTED_CURRENCIES.map((cur) => (
                            <option key={cur} value={cur}>
                              {CURRENCY_LABELS[cur]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="jt-field">
                        <label
                          className="jt-label"
                          htmlFor="jt-edit-contactPerson"
                        >
                          Contact Person
                        </label>
                        <input
                          id="jt-edit-contactPerson"
                          className="jt-input"
                          placeholder="Recruiter / Hiring Manager name"
                          value={editForm.contactPerson || ""}
                          onChange={(e) =>
                            handleEditFormChange(
                              "contactPerson",
                              e.target.value
                            )
                          }
                        />
                      </div>
                      <div className="jt-field">
                        <label
                          className="jt-label"
                          htmlFor="jt-edit-contactEmail"
                        >
                          Contact Email
                        </label>
                        <input
                          id="jt-edit-contactEmail"
                          type="email"
                          className="jt-input"
                          placeholder="recruiter@company.com"
                          value={editForm.contactEmail || ""}
                          onChange={(e) =>
                            handleEditFormChange("contactEmail", e.target.value)
                          }
                        />
                      </div>
                      <div className="jt-field">
                        <DateTimePicker
                          id="jt-edit-followUpDate"
                          value={editForm.followUpDate || ""}
                          onChange={(v) =>
                            handleEditFormChange("followUpDate", v)
                          }
                          label="Follow-Up Date & Time"
                          placeholder="Select date & time"
                        />
                      </div>
                      <div className="jt-field">
                        <DateTimePicker
                          id="jt-edit-interviewDate"
                          value={editForm.interviewDate || ""}
                          onChange={(v) =>
                            handleEditFormChange("interviewDate", v)
                          }
                          label="Next Interview Date"
                          placeholder="Select date & time"
                        />
                      </div>
                    </div>

                    {/* Tags */}
                    <div className="jt-field">
                      <span className="jt-label">Tags</span>
                      <div
                        className="jt-tag-list"
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "6px",
                          marginBottom: "8px",
                        }}
                      >
                        {editTags.map((tag) => (
                          <span
                            key={tag}
                            className="jt-tag"
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              padding: "2px 8px",
                              borderRadius: "var(--radius-pill)",
                              backgroundColor: "var(--accent-soft)",
                              color: "var(--accent-text)",
                              fontSize: "var(--text-xs)",
                            }}
                          >
                            {tag}
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(tag)}
                              style={{
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                color: "inherit",
                                padding: 0,
                                lineHeight: 1,
                              }}
                            >
                              <XIcon size={14} strokeWidth={2} />
                            </button>
                          </span>
                        ))}
                      </div>
                      <form
                        onSubmit={handleAddTag}
                        style={{ display: "flex", gap: "6px" }}
                      >
                        <input
                          name="newTag"
                          type="text"
                          className="jt-input"
                          placeholder="+ Add tag"
                          style={{ flex: 1 }}
                        />
                        <button type="submit" className="jt-btn jt-btn--sm">
                          Add
                        </button>
                      </form>
                    </div>

                    {/* Pipeline Stage Selector */}
                    <div className="jt-field">
                      <label className="jt-label" htmlFor="jt-reader-stage">
                        Pipeline Stage
                      </label>
                      <select
                        id="jt-reader-stage"
                        className="jt-select"
                        value={selectedJob.status}
                        onChange={(e) =>
                          handleStageChange(
                            selectedJob.id,
                            e.target.value as JobStatus
                          )
                        }
                      >
                        {STATUS_ORDER.map((stage) => (
                          <option key={stage} value={stage}>
                            {statusLabel(stage)}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Application Notes */}
                    <div className="jt-field">
                      <label className="jt-label" htmlFor="jt-reader-notes">
                        <span>Application Notes</span>
                        <span className="jt-label-hint">Saves with form</span>
                      </label>
                      <textarea
                        id="jt-reader-notes"
                        className="jt-textarea"
                        style={{ minHeight: "86px" }}
                        placeholder="Interview takeaways, compensation notes, hiring manager..."
                        value={readerNotes}
                        onChange={(e) => setReaderNotes(e.target.value)}
                      />
                    </div>

                    {/* Highlighted Snippet Callout */}
                    <div className="jt-field">
                      <label className="jt-label" htmlFor="jt-reader-snippet">
                        Saved Job Spec Snippet
                      </label>
                      <input
                        id="jt-reader-snippet"
                        type="text"
                        className="jt-input"
                        placeholder="Paste or edit key role requirement..."
                        value={readerSnippet}
                        onChange={(e) => setReaderSnippet(e.target.value)}
                      />
                    </div>

                    {/* Interview Management */}
                    <div className="jt-field">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: "8px",
                        }}
                      >
                        <span className="jt-label">Interviews</span>
                        <span
                          className="jt-mono"
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {editInterviews.length} scheduled
                        </span>
                      </div>
                      {editInterviews.map((interview) => (
                        <div
                          key={interview.id}
                          className="jt-interview-card"
                          style={{
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "var(--radius-md)",
                            padding: "10px",
                            marginBottom: "8px",
                            backgroundColor: "var(--bg-surface)",
                          }}
                        >
                          {editingInterviewId === interview.id ? (
                            <div>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "1fr 1fr",
                                  gap: "8px",
                                  marginBottom: "8px",
                                }}
                              >
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-int-title-${interview.id}`}
                                  >
                                    Title
                                  </label>
                                  <input
                                    id={`jt-int-title-${interview.id}`}
                                    className="jt-input"
                                    value={
                                      editInterviewDraft.title ||
                                      interview.title
                                    }
                                    onChange={(e) =>
                                      setEditInterviewDraft({
                                        ...editInterviewDraft,
                                        title: e.target.value,
                                      })
                                    }
                                    required
                                  />
                                </div>
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <DateTimePicker
                                    id={`jt-int-date-${interview.id}`}
                                    value={
                                      editInterviewDraft.date ||
                                      interview.date
                                    }
                                    onChange={(v) =>
                                      setEditInterviewDraft({
                                        ...editInterviewDraft,
                                        date: v,
                                      })
                                    }
                                    label="Date & Time"
                                    placeholder="Select date & time"
                                  />
                                </div>
                              </div>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "1fr 1fr",
                                  gap: "8px",
                                  marginBottom: "8px",
                                }}
                              >
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-int-duration-${interview.id}`}
                                  >
                                    Duration (min)
                                  </label>
                                  <input
                                    id={`jt-int-duration-${interview.id}`}
                                    type="number"
                                    className="jt-input"
                                    value={
                                      editInterviewDraft.durationMinutes ||
                                      interview.durationMinutes ||
                                      ""
                                    }
                                    onChange={(e) =>
                                      setEditInterviewDraft({
                                        ...editInterviewDraft,
                                        durationMinutes:
                                          parseInt(e.target.value) || undefined,
                                      })
                                    }
                                  />
                                </div>
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-int-interviewer-${interview.id}`}
                                  >
                                    Interviewer
                                  </label>
                                  <input
                                    id={`jt-int-interviewer-${interview.id}`}
                                    className="jt-input"
                                    placeholder="Name"
                                    value={
                                      editInterviewDraft.interviewer ||
                                      interview.interviewer ||
                                      ""
                                    }
                                    onChange={(e) =>
                                      setEditInterviewDraft({
                                        ...editInterviewDraft,
                                        interviewer: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "1fr 1fr",
                                  gap: "8px",
                                  marginBottom: "8px",
                                }}
                              >
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-int-location-${interview.id}`}
                                  >
                                    Location / Link
                                  </label>
                                  <input
                                    id={`jt-int-location-${interview.id}`}
                                    className="jt-input"
                                    placeholder="Office address or video call link"
                                    value={
                                      editInterviewDraft.locationOrLink ||
                                      interview.locationOrLink ||
                                      ""
                                    }
                                    onChange={(e) =>
                                      setEditInterviewDraft({
                                        ...editInterviewDraft,
                                        locationOrLink: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                              <div
                                className="jt-field"
                                style={{ marginBottom: "8px" }}
                              >
                                <label
                                  className="jt-label"
                                  htmlFor={`jt-int-notes-${interview.id}`}
                                >
                                  Notes
                                </label>
                                <textarea
                                  id={`jt-int-notes-${interview.id}`}
                                  className="jt-textarea"
                                  style={{ minHeight: "60px" }}
                                  value={
                                    editInterviewDraft.notes ||
                                    interview.notes ||
                                    ""
                                  }
                                  onChange={(e) =>
                                    setEditInterviewDraft({
                                      ...editInterviewDraft,
                                      notes: e.target.value,
                                    })
                                  }
                                />
                              </div>
                              <div style={{ display: "flex", gap: "6px" }}>
                                <button
                                  type="button"
                                  className="jt-btn jt-btn--primary jt-btn--sm"
                                  onClick={handleUpdateInterview}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="jt-btn jt-btn--ghost jt-btn--sm"
                                  onClick={handleCancelInterviewEdit}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "flex-start",
                                  justifyContent: "space-between",
                                  gap: "8px",
                                  marginBottom: "6px",
                                }}
                              >
                                <div style={{ flex: 1 }}>
                                  <div
                                    style={{
                                      fontWeight: 600,
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    {interview.title}
                                  </div>
                                  <div
                                    className="jt-mono"
                                    style={{
                                      fontSize: "var(--text-xs)",
                                      color: "var(--text-muted)",
                                    }}
                                  >
                                    {formatDateTime(interview.date)}
                                  </div>
                                </div>
                                <div style={{ display: "flex", gap: "4px" }}>
                                  <button
                                    type="button"
                                    className="jt-btn jt-btn--ghost jt-btn--icon jt-btn--sm"
                                    onClick={() =>
                                      handleEditInterview(interview)
                                    }
                                    title="Edit"
                                  >
                                    <EditIcon size={14} strokeWidth={2} />
                                  </button>
                                  <button
                                    type="button"
                                    className="jt-btn jt-btn--ghost jt-btn--icon jt-btn--sm"
                                    style={{ color: "var(--color-danger-fg)" }}
                                    onClick={() =>
                                      handleDeleteInterview(interview.id)
                                    }
                                    title="Delete"
                                  >
                                    <TrashIcon size={14} strokeWidth={2} />
                                  </button>
                                </div>
                              </div>
                              {interview.interviewer && (
                                <div
                                  className="jt-mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  Interviewer: {interview.interviewer}
                                </div>
                              )}
                              {interview.locationOrLink && (
                                <div
                                  className="jt-mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>Interview link:</span>{" "}
                                  {renderInterviewLinks(interview.locationOrLink)}
                                </div>
                              )}
                              {interview.durationMinutes && (
                                <div
                                  className="jt-mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  Duration: {interview.durationMinutes} min
                                </div>
                              )}
                              {interview.notes && (
                                <div
                                  style={{
                                    marginTop: "6px",
                                    padding: "8px",
                                    backgroundColor: "var(--bg-subtle)",
                                    borderRadius: "var(--radius-sm)",
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  {renderNotes(interview.notes)}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                      <div
                        style={{
                          borderTop: "1px dashed var(--border-subtle)",
                          paddingTop: "12px",
                        }}
                      >
                        <h4
                          style={{
                            fontSize: "var(--text-sm)",
                            fontWeight: 600,
                            marginBottom: "8px",
                          }}
                        >
                          Add Interview
                        </h4>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "8px",
                            marginBottom: "8px",
                          }}
                        >
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-int-title"
                            >
                              Title
                            </label>
                            <input
                              id="jt-new-int-title"
                              className="jt-input"
                              placeholder="Technical Screen"
                              value={addInterviewDraft.title || ""}
                              onChange={(e) =>
                                setAddInterviewDraft({
                                  ...addInterviewDraft,
                                  title: e.target.value,
                                })
                              }
                              required
                            />
                          </div>
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <DateTimePicker
                              id="jt-new-int-date"
                              value={addInterviewDraft.date || ""}
                              onChange={(v) =>
                                setAddInterviewDraft({
                                  ...addInterviewDraft,
                                  date: v,
                                })
                              }
                              label="Date & Time"
                              placeholder="Select date & time"
                            />
                          </div>
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "8px",
                            marginBottom: "8px",
                          }}
                        >
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-int-duration"
                            >
                              Duration (min)
                            </label>
                            <input
                              id="jt-new-int-duration"
                              type="number"
                              className="jt-input"
                              placeholder="60"
                              value={addInterviewDraft.durationMinutes || ""}
                              onChange={(e) =>
                                setAddInterviewDraft({
                                  ...addInterviewDraft,
                                  durationMinutes:
                                    parseInt(e.target.value) || undefined,
                                })
                              }
                            />
                          </div>
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-int-interviewer"
                            >
                              Interviewer
                            </label>
                            <input
                              id="jt-new-int-interviewer"
                              className="jt-input"
                              placeholder="Name"
                              value={addInterviewDraft.interviewer || ""}
                              onChange={(e) =>
                                setAddInterviewDraft({
                                  ...addInterviewDraft,
                                  interviewer: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "8px",
                            marginBottom: "8px",
                          }}
                        >
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-int-location"
                            >
                              Location / Link
                            </label>
                            <input
                              id="jt-new-int-location"
                              className="jt-input"
                              placeholder="Office address or video call link"
                              value={addInterviewDraft.locationOrLink || ""}
                              onChange={(e) =>
                                setAddInterviewDraft({
                                  ...addInterviewDraft,
                                  locationOrLink: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                        <div
                          className="jt-field"
                          style={{ marginBottom: "8px" }}
                        >
                          <label
                            className="jt-label"
                            htmlFor="jt-new-int-notes"
                          >
                            Notes
                          </label>
                          <textarea
                            id="jt-new-int-notes"
                            className="jt-textarea"
                            style={{ minHeight: "60px" }}
                            value={addInterviewDraft.notes || ""}
                            onChange={(e) =>
                              setAddInterviewDraft({
                                ...addInterviewDraft,
                                notes: e.target.value,
                              })
                            }
                          />
                        </div>
                        <button
                          type="button"
                          className="jt-btn jt-btn--primary jt-btn--sm"
                          onClick={handleAddInterview}
                        >
                          Add Interview
                        </button>
                      </div>
                    </div>

                    {/* Document Management */}
                    <div className="jt-field">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginBottom: "8px",
                        }}
                      >
                        <span className="jt-label">Documents</span>
                        <span
                          className="jt-mono"
                          style={{
                            fontSize: "var(--text-xs)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {editDocuments.length} attached
                        </span>
                      </div>
                      {editDocuments.map((document) => (
                        <div
                          key={document.id}
                          className="jt-document-card"
                          style={{
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "var(--radius-md)",
                            padding: "10px",
                            marginBottom: "8px",
                            backgroundColor: "var(--bg-surface)",
                          }}
                        >
                          {editingDocumentId === document.id ? (
                            <form onSubmit={handleUpdateDocument}>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "1fr 1fr",
                                  gap: "8px",
                                  marginBottom: "8px",
                                }}
                              >
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-doc-type-${document.id}`}
                                  >
                                    Type
                                  </label>
                                  <select
                                    id={`jt-doc-type-${document.id}`}
                                    className="jt-select"
                                    value={
                                      editDocumentDraft.type || document.type
                                    }
                                    onChange={(e) =>
                                      setEditDocumentDraft({
                                        ...editDocumentDraft,
                                        type: e.target.value as DocumentType,
                                      })
                                    }
                                  >
                                    {Object.entries(DOCUMENT_TYPE_CONFIG).map(
                                      ([key, config]) => (
                                        <option key={key} value={key}>
                                          {config.label}
                                        </option>
                                      )
                                    )}
                                  </select>
                                </div>
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-doc-label-${document.id}`}
                                  >
                                    Label
                                  </label>
                                  <input
                                    id={`jt-doc-label-${document.id}`}
                                    className="jt-input"
                                    placeholder="My Resume"
                                    value={
                                      editDocumentDraft.label || document.label
                                    }
                                    onChange={(e) =>
                                      setEditDocumentDraft({
                                        ...editDocumentDraft,
                                        label: e.target.value,
                                      })
                                    }
                                    required
                                  />
                                </div>
                              </div>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "1fr 1fr",
                                  gap: "8px",
                                  marginBottom: "8px",
                                }}
                              >
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-doc-url-${document.id}`}
                                  >
                                    URL
                                  </label>
                                  <input
                                    id={`jt-doc-url-${document.id}`}
                                    type="url"
                                    className="jt-input jt-input--mono"
                                    placeholder="https://..."
                                    value={
                                      editDocumentDraft.url ||
                                      document.url ||
                                      ""
                                    }
                                    onChange={(e) =>
                                      setEditDocumentDraft({
                                        ...editDocumentDraft,
                                        url: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                                <div
                                  className="jt-field"
                                  style={{ marginBottom: 0 }}
                                >
                                  <label
                                    className="jt-label"
                                    htmlFor={`jt-doc-filename-${document.id}`}
                                  >
                                    File Name
                                  </label>
                                  <input
                                    id={`jt-doc-filename-${document.id}`}
                                    className="jt-input"
                                    placeholder="resume.pdf"
                                    value={
                                      editDocumentDraft.fileName ||
                                      document.fileName ||
                                      ""
                                    }
                                    onChange={(e) =>
                                      setEditDocumentDraft({
                                        ...editDocumentDraft,
                                        fileName: e.target.value,
                                      })
                                    }
                                  />
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: "6px" }}>
                                <button
                                  type="submit"
                                  className="jt-btn jt-btn--primary jt-btn--sm"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  className="jt-btn jt-btn--ghost jt-btn--sm"
                                  onClick={handleCancelDocumentEdit}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "8px",
                                  marginBottom: "6px",
                                }}
                              >
                                <div
                                  style={{
                                    flex: 1,
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "8px",
                                  }}
                                >
                                  <span style={{ fontSize: "16px" }}>
                                    {DOCUMENT_TYPE_CONFIG[document.type]
                                      ?.icon || "📎"}
                                  </span>
                                  <div>
                                    <div
                                      style={{
                                        fontWeight: 600,
                                        color: "var(--text-primary)",
                                      }}
                                    >
                                      {document.label}
                                    </div>
                                    <div
                                      className="jt-mono"
                                      style={{
                                        fontSize: "var(--text-xs)",
                                        color: "var(--text-muted)",
                                      }}
                                    >
                                      {DOCUMENT_TYPE_CONFIG[document.type]
                                        ?.label || document.type}
                                    </div>
                                  </div>
                                </div>
                                <div style={{ display: "flex", gap: "4px" }}>
                                  <button
                                    type="button"
                                    className="jt-btn jt-btn--ghost jt-btn--icon jt-btn--sm"
                                    onClick={() => handleEditDocument(document)}
                                    title="Edit"
                                  >
                                    <EditIcon size={14} strokeWidth={2} />
                                  </button>
                                  <button
                                    type="button"
                                    className="jt-btn jt-btn--ghost jt-btn--icon jt-btn--sm"
                                    style={{ color: "var(--color-danger-fg)" }}
                                    onClick={() =>
                                      handleDeleteDocument(document.id)
                                    }
                                    title="Delete"
                                  >
                                    <TrashIcon size={14} strokeWidth={2} />
                                  </button>
                                </div>
                              </div>
                              {document.url && (
                                <a
                                  href={document.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="jt-mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--accent-primary)",
                                  }}
                                >
                                  Open ↗
                                </a>
                              )}
                              {document.fileName && (
                                <div
                                  className="jt-mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-secondary)",
                                  }}
                                >
                                  File: {document.fileName}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ))}
                      <div
                        style={{
                          borderTop: "1px dashed var(--border-subtle)",
                          paddingTop: "12px",
                        }}
                      >
                        <h4
                          style={{
                            fontSize: "var(--text-sm)",
                            fontWeight: 600,
                            marginBottom: "8px",
                          }}
                        >
                          Add Document
                        </h4>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "8px",
                            marginBottom: "8px",
                          }}
                        >
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-doc-type"
                            >
                              Type
                            </label>
                            <select
                              id="jt-new-doc-type"
                              className="jt-select"
                              value={editDocumentDraft.type}
                              onChange={(e) =>
                                setEditDocumentDraft({
                                  ...editDocumentDraft,
                                  type: e.target.value as DocumentType,
                                })
                              }
                            >
                              {Object.entries(DOCUMENT_TYPE_CONFIG).map(
                                ([key, config]) => (
                                  <option key={key} value={key}>
                                    {config.label}
                                  </option>
                                )
                              )}
                            </select>
                          </div>
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-doc-label"
                            >
                              Label
                            </label>
                            <input
                              id="jt-new-doc-label"
                              className="jt-input"
                              placeholder="My Resume"
                              value={editDocumentDraft.label || ""}
                              onChange={(e) =>
                                setEditDocumentDraft({
                                  ...editDocumentDraft,
                                  label: e.target.value,
                                })
                              }
                              required
                            />
                          </div>
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "8px",
                            marginBottom: "8px",
                          }}
                        >
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-doc-url"
                            >
                              URL
                            </label>
                            <input
                              id="jt-new-doc-url"
                              type="url"
                              className="jt-input jt-input--mono"
                              placeholder="https://..."
                              value={editDocumentDraft.url || ""}
                              onChange={(e) =>
                                setEditDocumentDraft({
                                  ...editDocumentDraft,
                                  url: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div className="jt-field" style={{ marginBottom: 0 }}>
                            <label
                              className="jt-label"
                              htmlFor="jt-new-doc-filename"
                            >
                              File Name
                            </label>
                            <input
                              id="jt-new-doc-filename"
                              className="jt-input"
                              placeholder="resume.pdf"
                              value={editDocumentDraft.fileName || ""}
                              onChange={(e) =>
                                setEditDocumentDraft({
                                  ...editDocumentDraft,
                                  fileName: e.target.value,
                                })
                              }
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          className="jt-btn jt-btn--primary jt-btn--sm"
                          onClick={handleAddDocument}
                        >
                          Add Document
                        </button>
                      </div>
                    </div>

                    {/* Milestone Checklist */}
                    <div className="jt-field">
                      <span className="jt-label">Milestone Checklist</span>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "3px",
                        }}
                      >
                        {(selectedJob.checklist || []).map((item) => (
                          <label
                            key={item.id}
                            className={`jt-checklist-item ${item.done ? "is-done" : ""}`}
                          >
                            <input
                              type="checkbox"
                              checked={item.done}
                              onChange={() =>
                                handleToggleChecklistItem(
                                  selectedJob.id,
                                  item.id
                                )
                              }
                            />
                            <span>{item.text}</span>
                          </label>
                        ))}
                      </div>
                      <form
                        className="reader-checklist-add"
                        onSubmit={handleAddChecklistItem}
                      >
                        <input
                          type="text"
                          className="jt-input"
                          placeholder="+ Add milestone step..."
                          value={newCheckText}
                          onChange={(e) => setNewCheckText(e.target.value)}
                        />
                        <button type="submit" className="jt-btn jt-btn--sm">
                          Add
                        </button>
                      </form>
                    </div>

                    {/* Footer Actions */}
                    <div className="job-detail-panel-footer">
                      <button
                        type="submit"
                        className="jt-btn jt-btn--primary jt-btn--sm jt-btn--full"
                      >
                        Save All Changes
                      </button>
                      <button
                        type="button"
                        className="jt-btn jt-btn--ghost jt-btn--sm jt-btn--full"
                        onClick={handleCancelEditMode}
                      >
                        Cancel
                      </button>
                      {confirmDeleteId === selectedJob.id ? (
                        <div className="jt-confirm-bar">
                          <span>Remove permanently?</span>
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              className="jt-btn jt-btn--danger jt-btn--sm"
                              onClick={() => handleDeleteJob(selectedJob.id)}
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              className="jt-btn jt-btn--sm"
                              onClick={() => setConfirmDeleteId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="jt-btn jt-btn--ghost jt-btn--sm jt-btn--full"
                          style={{ color: "var(--color-danger-fg)" }}
                          onClick={() => setConfirmDeleteId(selectedJob.id)}
                        >
                          Delete Application
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              ) : (
                <>
                  {/* Pipeline Stage Selector */}
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-reader-stage">
                      Pipeline Stage
                    </label>
                    <select
                      id="jt-reader-stage"
                      className="jt-select"
                      value={selectedJob.status}
                      onChange={(e) =>
                        handleStageChange(
                          selectedJob.id,
                          e.target.value as JobStatus
                        )
                      }
                    >
                      {STATUS_ORDER.map((stage) => (
                        <option key={stage} value={stage}>
                          {statusLabel(stage)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Application Notes */}
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-reader-notes">
                      <span>Application Notes</span>
                      <span className="jt-label-hint">Saves on blur</span>
                    </label>
                    <textarea
                      id="jt-reader-notes"
                      className="jt-textarea"
                      style={{ minHeight: "86px" }}
                      placeholder="Interview takeaways, compensation notes, hiring manager..."
                      value={readerNotes}
                      onChange={(e) => setReaderNotes(e.target.value)}
                      onBlur={() => handleSaveReaderDetails(true)}
                    />
                  </div>

                  {/* Highlighted Snippet Callout */}
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-reader-snippet">
                      Saved Job Spec Snippet
                    </label>
                    {readerSnippet ? (
                      <div className="jt-snippet-quote">“{readerSnippet}”</div>
                    ) : null}
                    <input
                      id="jt-reader-snippet"
                      type="text"
                      className="jt-input"
                      placeholder="Paste or edit key role requirement..."
                      value={readerSnippet}
                      onChange={(e) => setReaderSnippet(e.target.value)}
                      onBlur={() => handleSaveReaderDetails(true)}
                    />
                  </div>

                  {/* Milestone Checklist */}
                  <div className="jt-field">
                    <span className="jt-label">Milestone Checklist</span>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "3px",
                      }}
                    >
                      {(selectedJob.checklist || []).map((item) => (
                        <label
                          key={item.id}
                          className={`jt-checklist-item ${item.done ? "is-done" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={item.done}
                            onChange={() =>
                              handleToggleChecklistItem(selectedJob.id, item.id)
                            }
                          />
                          <span>{item.text}</span>
                        </label>
                      ))}
                    </div>
                    <form
                      className="reader-checklist-add"
                      onSubmit={handleAddChecklistItem}
                    >
                      <input
                        type="text"
                        className="jt-input"
                        placeholder="+ Add milestone step..."
                        value={newCheckText}
                        onChange={(e) => setNewCheckText(e.target.value)}
                      />
                      <button type="submit" className="jt-btn jt-btn--sm">
                        Add
                      </button>
                    </form>
                  </div>

                  {/* Interview Summary (Read-only) */}
                  {(selectedJob.interviews || []).length > 0 && (
                    <div className="jt-field">
                      <span className="jt-label">Interviews</span>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                        }}
                      >
                        {(selectedJob.interviews || []).map((interview) => (
                          <div
                            key={interview.id}
                            style={{
                              border: "1px solid var(--border-subtle)",
                              borderRadius: "var(--radius-md)",
                              padding: "10px",
                              backgroundColor: "var(--bg-surface)",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "flex-start",
                                justifyContent: "space-between",
                                gap: "8px",
                                marginBottom: "6px",
                              }}
                            >
                              <div style={{ flex: 1 }}>
                                <div
                                  style={{
                                    fontWeight: 600,
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  {interview.title}
                                </div>
                                <div
                                  className="jt-mono"
                                  style={{
                                    fontSize: "var(--text-xs)",
                                    color: "var(--text-muted)",
                                  }}
                                >
                                  {formatDateTime(interview.date)}
                                </div>
                              </div>
                            </div>
                            {interview.interviewer && (
                              <div
                                className="jt-mono"
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                Interviewer: {interview.interviewer}
                              </div>
                            )}
                            {interview.locationOrLink && (
                              <div
                                className="jt-mono"
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>Interview link:</span>{" "}
                                {renderInterviewLinks(interview.locationOrLink)}
                              </div>
                            )}
                            {interview.durationMinutes && (
                              <div
                                className="jt-mono"
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                Duration: {interview.durationMinutes} min
                              </div>
                            )}
                            {interview.notes && (
                              <div
                                style={{
                                  marginTop: "6px",
                                  padding: "8px",
                                  backgroundColor: "var(--bg-subtle)",
                                  borderRadius: "var(--radius-sm)",
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                {renderNotes(interview.notes)}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Document Summary (Read-only) */}
                  {(selectedJob.documents || []).length > 0 && (
                    <div className="jt-field">
                      <span className="jt-label">Documents</span>
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "8px",
                        }}
                      >
                        {(selectedJob.documents || []).map((document) => (
                          <div
                            key={document.id}
                            style={{
                              border: "1px solid var(--border-subtle)",
                              borderRadius: "var(--radius-md)",
                              padding: "10px",
                              backgroundColor: "var(--bg-surface)",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: "8px",
                                marginBottom: "6px",
                              }}
                            >
                              <div
                                style={{
                                  flex: 1,
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "8px",
                                }}
                              >
                                <span style={{ fontSize: "16px" }}>
                                  {DOCUMENT_TYPE_CONFIG[document.type]?.icon ||
                                    "📎"}
                                </span>
                                <div>
                                  <div
                                    style={{
                                      fontWeight: 600,
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    {document.label}
                                  </div>
                                  <div
                                    className="jt-mono"
                                    style={{
                                      fontSize: "var(--text-xs)",
                                      color: "var(--text-muted)",
                                    }}
                                  >
                                    {DOCUMENT_TYPE_CONFIG[document.type]
                                      ?.label || document.type}
                                  </div>
                                </div>
                              </div>
                            </div>
                            {document.url && (
                              <a
                                href={document.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="jt-mono"
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--accent-primary)",
                                }}
                              >
                                Open ↗
                              </a>
                            )}
                            {document.fileName && (
                              <div
                                className="jt-mono"
                                style={{
                                  fontSize: "var(--text-xs)",
                                  color: "var(--text-secondary)",
                                }}
                              >
                                File: {document.fileName}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Tags Display (Read-only) */}
                  {() => {
                    const tags = selectedJob.tags || [];
                    if (tags.length === 0) return null;
                    return (
                      <div className="jt-field">
                        <span className="jt-label">Tags</span>
                        <div
                          className="jt-tag-list"
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: "6px",
                          }}
                        >
                          {tags.map((tag) => (
                            <span
                              key={tag}
                              className="jt-tag"
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "2px 8px",
                                borderRadius: "var(--radius-pill)",
                                backgroundColor: "var(--accent-soft)",
                                color: "var(--accent-text)",
                                fontSize: "var(--text-xs)",
                              }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  }}

                  {/* Activity Timeline */}
                  <div className="jt-field">
                    <span className="jt-label">Activity Timeline</span>
                    <div className="jt-timeline">
                      {(
                        multiSort(
                          selectedJob.timeline || [
                            {
                              id: `tl-curr-${selectedJob.id}`,
                              label: `Current stage: ${STATUS_CONFIG[selectedJob.status].label}`,
                              date:
                                selectedJob.updatedDate ||
                                selectedJob.appliedDate,
                            },
                            {
                              id: `tl-saved-${selectedJob.id}`,
                              label: "Saved to Job Tracker",
                              date: selectedJob.appliedDate,
                            },
                          ],
                          [{ key: "date", order: "asc" } as const]
                        )
                      ).map((ev) => (
                        <div key={ev.id} className="jt-timeline-item">
                          <div
                            style={{
                              fontWeight: 600,
                              color: "var(--text-primary)",
                            }}
                          >
                            {ev.label}
                          </div>
                          <div
                            className="jt-mono"
                            style={{
                              fontSize: "11px",
                              color: "var(--text-muted)",
                            }}
                          >
                            {formatDateTime(ev.date)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Footer Actions + Inline Destructive Confirmation */}
                  <div className="job-detail-panel-footer">
                    <button
                      type="button"
                      className="jt-btn jt-btn--primary jt-btn--sm jt-btn--full"
                      onClick={() => handleSaveReaderDetails(false)}
                    >
                      Save Changes
                    </button>

                    {confirmDeleteId === selectedJob.id ? (
                      <div className="jt-confirm-bar">
                        <span>Remove permanently?</span>
                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            type="button"
                            className="jt-btn jt-btn--danger jt-btn--sm"
                            onClick={() => handleDeleteJob(selectedJob.id)}
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            className="jt-btn jt-btn--sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="jt-btn jt-btn--ghost jt-btn--sm jt-btn--full"
                        style={{ color: "var(--color-danger-fg)" }}
                        onClick={() => setConfirmDeleteId(selectedJob.id)}
                      >
                        Delete Application
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>
        </>
      )}

      {/* Quick Search Dialog (Cmd/Ctrl+K) */}
      {searchDialogOpen && (
        <>
          <div
            className="search-dialog-backdrop is-open"
            onClick={() => setSearchDialogOpen(false)}
            role="presentation"
          />
          <aside className="search-dialog-panel" aria-label="Quick Search Results">
            <div className="search-dialog-header">
              <span className="search-dialog-title">Search everything…</span>
              <button
                type="button"
                className="search-dialog-close"
                title="Close search (Esc)"
                aria-label="Close search dialog"
                onClick={() => setSearchDialogOpen(false)}
              >
                Esc
              </button>
            </div>
            <div className="search-dialog-input-wrap">
              <input
                ref={dialogSearchInputRef}
                type="search"
                className="search-dialog-input"
                placeholder="Search company, role, notes…"
                value={dialogSearchQuery}
                onChange={(e) => {
                  setDialogSearchQuery(e.target.value);
                  setSelectedResultIndex(-1);
                }}
                autoFocus
              />
            </div>
            <div
              className="search-dialog-results"
              ref={dialogResultsRef}
            >
              {dialogSearchQuery.trim() === "" ? (
                <div className="search-dialog-empty">
                  <div className="search-dialog-empty-title">Start typing</div>
                  <div className="search-dialog-hint">
                    Search company, role, notes, or snippets.
                  </div>
                </div>
              ) : dialogSearchResults.length === 0 ? (
                <div className="search-dialog-empty">
                  <div className="search-dialog-empty-title">
                    No matches found
                  </div>
                  <div className="search-dialog-hint">
                    Try a different company, role, or keyword.
                  </div>
                </div>
              ) : (
                <>
                  <span className="search-dialog-section-label">
                    Suggestions
                  </span>
                  {dialogSearchResults.map((job, idx) => (
                    <div
                      key={job.id}
                      className={`search-dialog-result-item ${
                        selectedResultIndex === idx
                          ? "is-selected"
                          : ""
                      }`}
                      data-selected={selectedResultIndex === idx}
                      onClick={() => handleSelectSearchResult(job.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSelectSearchResult(job.id);
                        }
                      }}
                    >
                      <div className="search-dialog-result-avatar">
                        {job.company.charAt(0)}
                      </div>
                      <div className="search-dialog-result-info">
                        <div className="search-dialog-result-company">
                          {job.company}
                        </div>
                        <div className="search-dialog-result-role">
                          {job.position}
                        </div>
                      </div>
                      <div className="search-dialog-result-meta">
                        {STATUS_CONFIG[job.status]?.label || job.status}
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
            <div className="search-dialog-footer">
              <div className="search-dialog-kbd">
                <kbd>↑</kbd><kbd>↓</kbd> to navigate{" "}
                <kbd>↵</kbd> to open
              </div>
              <div className="search-dialog-kbd">
                <kbd>Esc</kbd> to close
              </div>
            </div>
          </aside>
        </>
      )}

      {/* Non-Blocking Toast Feedback */}
      {toast && (
        <div className="jt-toast-region" role="status" aria-live="polite">
          <div className="jt-toast">✓ {toast}</div>
        </div>
      )}
    </div>
  );
};

/* ==========================================================================
   Mount Root
   ========================================================================== */
const rootElement = document.getElementById("root") || document.body;
createRoot(rootElement).render(
  <React.StrictMode>
    <OptionsApp />
  </React.StrictMode>
);
