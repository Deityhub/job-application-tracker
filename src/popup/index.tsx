/**
 * Popup UI for Job Application Tracker
 * Quick view and add functionality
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
import {
  STATUS_CONFIG,
  SOURCE_CONFIG,
  type JobApplication,
  type JobStatus,
  type JobSource,
  type TimelineEvent,
  type InterviewEvent,
} from "@shared/types";
import type { Reminder } from "@shared/storage";
import { reminderStorage } from "@shared/storage";
import { formatDate, formatDateTime, searchJobs } from "@shared/utils";
import { DatePicker, DateTimePicker } from "@shared/components";
import {
  queueReminderWrite,
  scheduleJobAlarms,
  scheduleReminderAlarm,
  syncInterviewReminders,
} from "@shared/reminders";
import "./styles.css";
import { Sun, Moon, X as XIcon, Edit as EditIcon } from "@shared/icons";
import {
  Currency,
  SUPPORTED_CURRENCIES,
  CURRENCY_LABELS,
  prepareSalaryForStorage,
} from "@shared/currency";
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
type PopupTab = "capture" | "recent";

const PIPELINE_STAGES: JobStatus[] = [
  "wishlist",
  "applied",
  "screening",
  "interviewing",
  "offer",
  "rejected",
  "withdrawn",
  "ghosted",
];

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
]);

/* ==========================================================================
   Helpers: URL Normalization & Page Title Parsing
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
    const cleanPath = parsed.pathname.replace(/\/+$/, "") || "/";
    parsed.pathname = cleanPath;
    return parsed.toString().toLowerCase();
  } catch {
    return rawUrl.trim().replace(/\/+$/, "").toLowerCase();
  }
}

function parseTabMetadata(
  tabTitle: string,
  tabUrl: string
): { title: string; company: string } {
  const cleaned = tabTitle
    .replace(
      /\s*\|\s*(LinkedIn|Wellfound|Greenhouse|Lever|Ashby|Workable|Indeed|Glassdoor).*$/i,
      ""
    )
    .replace(
      /\s*-\s*(LinkedIn|Wellfound|Greenhouse|Lever|Ashby|Workable|Indeed|Glassdoor).*$/i,
      ""
    )
    .trim();

  // Pattern 1: "Role Title at Company Name"
  const atMatch = cleaned.match(/^(.+?)\s+at\s+(.+)$/i);
  if (atMatch) {
    return { title: atMatch[1].trim(), company: atMatch[2].trim() };
  }

  // Pattern 2: "Company Name - Role Title" or "Role Title - Company Name"
  const dashParts = cleaned.split(/\s+[—–-]\s+/);
  if (dashParts.length >= 2) {
    return { title: dashParts[0].trim(), company: dashParts[1].trim() };
  }

  // Fallback company name from hostname
  let fallbackCompany = "";
  try {
    const host = new URL(tabUrl).hostname.replace(/^www\./, "");
    const root = host.split(".")[0] || "";
    if (
      root &&
      ![
        "linkedin",
        "wellfound",
        "greenhouse",
        "lever",
        "ashbyhq",
        "jobs",
      ].includes(root)
    ) {
      fallbackCompany = root.charAt(0).toUpperCase() + root.slice(1);
    }
  } catch {
    // Ignore invalid URLs (e.g. chrome://)
  }

  return { title: cleaned, company: fallbackCompany };
}

function formatTodayISO(): string {
  return new Date().toISOString();
}

/** ISO datetime string (YYYY-MM-DDTHH:mm) for datetime-local inputs, in local time. */
function formatNowISO(): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/* ==========================================================================
   Popup Application Component
   ========================================================================== */
const PopupApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PopupTab>("capture");
  const [jobs, setJobs] = useState<JobApplication[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [newReminderText, setNewReminderText] = useState("");
  const [theme, setTheme] = useState<ThemeMode>(resolveStoredTheme());

  // Capture form state
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [salary, setSalary] = useState("");
  const [currency, setCurrency] = useState<Currency>("USD");
  const [location, setLocation] = useState("");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [source, setSource] = useState<JobSource>("manual");
  const [tags, setTags] = useState<string[]>([]);
  const [newTag, setNewTag] = useState("");
  const [duplicateNotes, setDuplicateNotes] = useState("");

  // Duplicate view editable fields state
  const [dupLocation, setDupLocation] = useState("");
  const [dupContactPerson, setDupContactPerson] = useState("");
  const [dupContactEmail, setDupContactEmail] = useState("");
  const [dupFollowUpDate, setDupFollowUpDate] = useState("");
  const [dupTags, setDupTags] = useState<string[]>([]);
  const [dupSource, setDupSource] = useState<JobSource>("manual");
  const [dupSalary, setDupSalary] = useState("");
  const [newDupTag, setNewDupTag] = useState("");
  const [newDupCheckText, setNewDupCheckText] = useState("");
  const [newReminderDate, setNewReminderDate] = useState("");

  // Interview reminder lead time (minutes before an interview)
  const [reminderLeadMinutesSetting, setReminderLeadMinutesSetting] =
    useState<number | undefined>(undefined);

  // Search + inline editing state (Recent tab)
  const [recentQuery, setRecentQuery] = useState("");
  const [editorJobId, setEditorJobId] = useState<string | null>(null);
  const [dupPosition, setDupPosition] = useState("");
  const [dupCompany, setDupCompany] = useState("");
  const [dupUrl, setDupUrl] = useState("");
  const [dupAppliedDate, setDupAppliedDate] = useState("");
  const [dupInterviewDate, setDupInterviewDate] = useState("");
  const [dupSnippet, setDupSnippet] = useState("");
  const [editInterviews, setEditInterviews] = useState<InterviewEvent[]>([]);
  const [editInterviewDraft, setEditInterviewDraft] =
    useState<Partial<InterviewEvent>>({});
  const [editingInterviewId, setEditingInterviewId] = useState<string | null>(
    null,
  );

  // Non-blocking toast state
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2400);
  }, []);

  // Apply theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  // Initial load: Storage + Active Browser Tab + Content Script Metadata
  useEffect(() => {
    let isMounted = true;

    async function init() {
      try {
        // 1. Load saved jobs, reminders, and theme from chrome.storage.local
        const allStorage = (await chrome.storage.local.get(null)) ?? {};
        if (!isMounted) return;

        const rawJobs = Array.isArray(allStorage.jobApplications)
          ? allStorage.jobApplications
          : [];
        setJobs(rawJobs as JobApplication[]);

        const rawReminders = Array.isArray(allStorage.reminders)
          ? allStorage.reminders
          : [];
        setReminders(rawReminders as Reminder[]);

        setReminderLeadMinutesSetting(
          (allStorage.settings?.interviewReminderLeadMinutes as
            | number
            | undefined) ?? undefined,
        );

        const storedTheme = (allStorage.theme || allStorage.jt_theme) as
          | ThemeMode
          | undefined;
        if (
          storedTheme === "light" ||
          storedTheme === "dark" ||
          storedTheme === "system"
        ) {
          setTheme(storedTheme);
        }

        // 2. Query active browser tab for URL & title
        const [currentTab] = await chrome.tabs.query({
          active: true,
          currentWindow: true,
        });
        if (!isMounted || !currentTab?.url) return;

        const tabUrl = currentTab.url;
        if (tabUrl.startsWith("http://") || tabUrl.startsWith("https://")) {
          setUrl(tabUrl);
          const parsed = parseTabMetadata(currentTab.title || "", tabUrl);
          setTitle(parsed.title);
          setCompany(parsed.company);

          // 3. Ask content script for richer structured job metadata if available
          if (typeof currentTab.id === "number") {
            try {
              const extracted = await chrome.tabs.sendMessage(currentTab.id, {
                type: "EXTRACT_JOB_DATA",
              });
              if (isMounted && extracted) {
                if (extracted.title) setTitle(extracted.title);
                if (extracted.company) setCompany(extracted.company);
                if (extracted.salary) setSalary(extracted.salary);
                if (extracted.location) setLocation(extracted.location);
                if (extracted.source) setSource(extracted.source as JobSource);
              }
            } catch {
              // Content script not active on this host; fallback tab metadata is already populated
            }
          }
        }
      } catch (err) {
        console.error("[JobTracker Popup] Failed to initialize:", err);
      }
    }

    init();

    // Sync live if storage changes in background or options page
    const handleStorageChange = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      if (areaName !== "local") return;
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
      if (changes.jobApplications?.newValue) {
        setJobs(changes.jobApplications.newValue as JobApplication[]);
      }
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      isMounted = false;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  // Upgrade 1: Duplicate URL Detection
  const existingJob = useMemo(() => {
    if (!url) return undefined;
    const target = normalizeJobUrl(url);
    return jobs.find((j) => j.url && normalizeJobUrl(j.url) === target);
  }, [jobs, url]);

  // Job selected for inline editing from the Recent tab's search results
  const searchEditJob = useMemo(
    () =>
      editorJobId ? jobs.find((j) => j.id === editorJobId) ?? null : null,
    [jobs, editorJobId]
  );

  /** The job the popup's inline editor is currently bound to. */
  const editTargetJob = useMemo(
    () => (activeTab === "recent" ? searchEditJob : existingJob) ?? null,
    [activeTab, searchEditJob, existingJob]
  );

  // Search across every tracked job (recent list only shows the latest few)
  const searchResults = useMemo(
    () => searchJobs(jobs, recentQuery),
    [jobs, recentQuery],
  );

  function hydrateEditorDrafts(job: JobApplication | null): void {
    if (job) {
      setDuplicateNotes(job.notes || "");
      setDupLocation(job.location || "");
      setDupContactPerson(job.contactPerson || "");
      setDupContactEmail(job.contactEmail || "");
      setDupFollowUpDate(job.followUpDate || "");
      setDupTags(job.tags || []);
      setDupSource(job.source || "manual");
      setDupSalary(job.salaryRange || job.salary || "");
      setDupPosition(job.position || "");
      setDupCompany(job.company || "");
      setDupUrl(job.url || "");
      setDupAppliedDate(job.appliedDate ? job.appliedDate.slice(0, 10) : "");
      setDupInterviewDate(job.interviewDate || "");
      setDupSnippet(job.snippet || "");
      setEditInterviews(job.interviews || []);
      setEditingInterviewId(null);
      setEditInterviewDraft({});
      return;
    }
    // Clear duplicate view when there is no job to edit
    setDuplicateNotes("");
    setDupLocation("");
    setDupContactPerson("");
    setDupContactEmail("");
    setDupFollowUpDate("");
    setDupTags([]);
    setDupSource("manual");
    setDupSalary("");
    setDupPosition("");
    setDupCompany("");
    setDupUrl("");
    setDupAppliedDate("");
    setDupInterviewDate("");
    setDupSnippet("");
    setEditInterviews([]);
    setEditingInterviewId(null);
    setEditInterviewDraft({});
  }

  // Hydrate drafts when the inline editor switches to a different job
  // (capture-page duplicate or search-selected job). Keyed on the job id so
  // object-identity churn from persistJobs/storage writes does not wipe
  // unsaved drafts.
  const hydratedEditorJobIdRef = useRef<string | null>(null);
  useEffect(() => {
    const jobId = editTargetJob?.id ?? null;
    if (jobId === hydratedEditorJobIdRef.current) return;
    hydratedEditorJobIdRef.current = jobId;
    hydrateEditorDrafts(editTargetJob);
  }, [editTargetJob]);

  // Reset capture-form-only fields when the page job is already tracked
  useEffect(() => {
    if (!existingJob) return;
    setLocation("");
    setContactPerson("");
    setContactEmail("");
    setFollowUpDate("");
    setSource("manual");
    setTags([]);
    setNewTag("");
  }, [existingJob]);

  const persistJobs = useCallback(async (nextJobs: JobApplication[]) => {
    setJobs(nextJobs);
    await chrome.storage.local.set({ jobApplications: nextJobs });
  }, []);

  const persistReminders = useCallback(async (nextReminders: Reminder[]) => {
    setReminders(nextReminders);
    // Serialized against interview-reminder syncs in this page so a
    // whole-list write cannot interleave with a sync's read-modify-write.
    await queueReminderWrite(() =>
      chrome.storage.local.set({ reminders: nextReminders }),
    );
  }, []);

  /** Persist a per-job currency change immediately (there is no draft field). */
  const updateJobCurrency = useCallback(
    async (jobId: string, nextCurrency: Currency) => {
      const now = formatTodayISO();
      const updated = jobs.map((j) =>
        j.id === jobId
          ? {
              ...j,
              ...prepareSalaryForStorage({
                salary: j.salaryRange || j.salary || "",
                currency: nextCurrency,
              }),
              // Keep the currency even when no salary is set yet
              currency: nextCurrency,
              updatedDate: now,
            }
          : j
      );
      await persistJobs(updated);
      showToast("Currency updated");
    },
    [jobs, persistJobs, showToast]
  );

  /** Configured minutes before an interview the advance reminder fires. */
  const interviewReminderLeadMinutes = useMemo(() => {
    const stored = reminderLeadMinutesSetting;
    return typeof stored === "number" && !Number.isNaN(stored) ? stored : 30;
  }, [reminderLeadMinutesSetting]);

  // Save a brand-new job application
  const handleSaveNewJob = async (
    e: React.FormEvent,
    status: JobStatus = "applied"
  ) => {
    e.preventDefault();
    if (!title.trim() || !company.trim() || !url.trim()) return;

    const now = formatTodayISO();
    const jobId = `job-${Date.now()}`;

    // Follow-up date is already an ISO datetime string from DateTimePicker
    const followUpTimestamp = followUpDate || undefined;

    const newEntry: JobApplication = {
      id: jobId,
      company: company.trim(),
      position: title.trim(),
      location: location.trim() || undefined,
      url: url.trim(),
      source: source === "manual" ? undefined : source,
      ...prepareSalaryForStorage({ salary: salary.trim(), currency }),
      status: status,
      appliedDate: now,
      updatedDate: now,
      notes: notes.trim() || undefined,
      contactPerson: contactPerson.trim() || undefined,
      contactEmail: contactEmail.trim() || undefined,
      followUpDate: followUpTimestamp,
      tags: tags.length > 0 ? [...tags] : undefined,
      checklist: [
        {
          id: `chk-${Date.now()}-1`,
          jobId,
          text: "Tailor resume & submit application",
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

    await persistJobs([newEntry, ...jobs]);

    // Arm the follow-up / interview alarms directly so notifications fire
    // reliably without relying solely on the background listener
    await scheduleJobAlarms(newEntry);

    // Create a follow-up reminder when a follow-up date-time is set
    if (followUpTimestamp) {
      const nextReminders: Reminder[] = [
        {
          id: `rem-${Date.now()}`,
          jobId,
          type: "followup",
          date: followUpTimestamp,
          message: `Follow up on ${newEntry.position} at ${newEntry.company}`,
          dismissed: false,
        },
        ...reminders,
      ];
      await persistReminders(nextReminders);

      // Arm the reminder alarm directly
      await scheduleReminderAlarm(nextReminders[0]);
    }

    showToast(`Saved ${newEntry.company} — ${newEntry.position}`);
  };

  // Update status of an already-tracked job and record the stage change in the timeline
  const handleUpdateStatus = async (jobId: string, nextStatus: JobStatus) => {
    const now = formatTodayISO();
    const timelineEntry: TimelineEvent = {
      id: `tl-${Date.now()}-${nextStatus}`,
      label: `Stage changed to ${STATUS_CONFIG[nextStatus].label}`,
      date: now,
    };
    const updated = jobs.map((j) => {
      if (j.id !== jobId) return j;
      const existingTimeline = j.timeline ?? [];
      return {
        ...j,
        status: nextStatus,
        updatedDate: now,
        timeline: [...existingTimeline, timelineEntry], // appended; UI sorts ascending on render
      };
    });
    await persistJobs(updated);
    showToast(`Stage updated to ${STATUS_CONFIG[nextStatus].label}`);
  };

  // Save every editable field of the job bound to the inline editor
  const handleSaveEditedJob = async () => {
    const job = editTargetJob;
    if (!job) return;
    const now = formatTodayISO();

    // Follow-up and interview dates are ISO datetime strings from DateTimePicker
    const followUpTimestamp = dupFollowUpDate || undefined;
    const interviewTimestamp = dupInterviewDate || undefined;
    // Applied date is a date-only string from DatePicker
    const appliedTimestamp = dupAppliedDate
      ? new Date(`${dupAppliedDate}T00:00:00`).toISOString()
      : undefined;

    const updated = jobs.map((j) =>
      j.id === job.id
        ? {
            ...j,
            position: dupPosition.trim() || j.position,
            company: dupCompany.trim() || j.company,
            url: dupUrl.trim() || undefined,
            appliedDate: appliedTimestamp,
            interviewDate: interviewTimestamp,
            interviews: editInterviews,
            snippet: dupSnippet.trim() || undefined,
            notes: duplicateNotes.trim() || undefined,
            location: dupLocation.trim() || undefined,
            contactPerson: dupContactPerson.trim() || undefined,
            contactEmail: dupContactEmail.trim() || undefined,
            followUpDate: followUpTimestamp,
            tags: dupTags,
            source: dupSource,
            ...prepareSalaryForStorage({
              salary: dupSalary.trim(),
              currency: job.currency,
            }),
            timeline: [
              ...(j.timeline ?? []),
              {
                id: `tl-${Date.now()}`,
                label: "Updated in popup",
                date: now,
              },
            ],
            updatedDate: now,
          }
        : j
    );
    await persistJobs(updated);

    // Schedule follow-up / interview alarms directly so notifications fire
    const updatedJob = updated.find((j) => j.id === job.id);
    if (updatedJob) {
      await scheduleJobAlarms(updatedJob);
    }

    // Keep interview reminders (start + advance) in sync with the job
    try {
      await syncInterviewReminders({
        jobId: job.id,
        interviews: editInterviews,
        leadMinutes: interviewReminderLeadMinutes,
      });
      setReminders(await reminderStorage.getAll());
    } catch (err) {
      console.error("[JobTracker] Failed to sync interview reminders:", err);
    }

    showToast("Details updated");
  };

  // Tag management for duplicate view
  const handleAddDupTag = (e: React.FormEvent) => {
    e.preventDefault();
    const tag = newDupTag.trim();
    if (tag && !dupTags.includes(tag)) {
      setDupTags((prev) => [...prev, tag]);
      setNewDupTag("");
    }
  };

  const handleRemoveDupTag = (tag: string) => {
    setDupTags((prev) => prev.filter((t) => t !== tag));
  };

  // Checklist item management (bound to a job)
  const handleToggleDupChecklistItem = async (itemId: string) => {
    if (!editTargetJob) return;
    const now = formatTodayISO();
    const updated = jobs.map((j) => {
      if (j.id !== editTargetJob.id) return j;
      const nextList = (j.checklist || []).map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      );
      return { ...j, checklist: nextList, updatedDate: now };
    });
    await persistJobs(updated);
  };

  const handleAddDupChecklistItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTargetJob) return;
    const text = newDupCheckText.trim();
    if (!text) return;
    const now = formatTodayISO();
    const newItem = {
      id: `chk-${Date.now()}`,
      jobId: editTargetJob.id,
      text,
      done: false,
    };
    const updated = jobs.map((j) => {
      if (j.id !== editTargetJob.id) return j;
      return {
        ...j,
        checklist: [...(j.checklist || []), newItem],
        updatedDate: now,
      };
    });
    setNewDupCheckText("");
    await persistJobs(updated);
    showToast("Checklist item added");
  };

  const handleRemoveDupChecklistItem = (itemId: string) => {
    if (!editTargetJob) return;
    const updated = jobs.map((j) => {
      if (j.id !== editTargetJob.id) return j;
      return {
        ...j,
        checklist: (j.checklist || []).filter((item) => item.id !== itemId),
      };
    });
    // We don't persist here since we want to batch with other changes;
    // but for remove we persist immediately
    void chrome.storage.local.set({ jobApplications: updated });
    void setJobs(updated);
  };

  // ==========================================================================
  // Interview management (inline editor — mirrors the job page's capability)
  // ==========================================================================
  const handleAddInterview = () => {
    const title = (editInterviewDraft.title || "").trim();
    const date = editInterviewDraft.date;
    if (!title || !date) return;
    const newInterview: InterviewEvent = {
      id: `int-${Date.now()}`,
      title,
      date,
      durationMinutes: editInterviewDraft.durationMinutes,
      locationOrLink: editInterviewDraft.locationOrLink,
      interviewer: editInterviewDraft.interviewer,
      notes: editInterviewDraft.notes,
    };
    setEditInterviews((prev) => [...prev, newInterview]);
    setEditInterviewDraft({});
    setEditingInterviewId(null);
  };

  const handleUpdateInterview = () => {
    const title = (editInterviewDraft.title || "").trim();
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
          : int,
      ),
    );
    setEditInterviewDraft({});
    setEditingInterviewId(null);
  };

  const handleDeleteInterview = (interviewId: string) => {
    setEditInterviews((prev) => prev.filter((int) => int.id !== interviewId));
    setEditingInterviewId(null);
    setEditInterviewDraft({});
  };

  // Reminder handlers (separate from checklist)
  const handleToggleReminder = async (id: string) => {
    const updated = reminders.map((r) =>
      r.id === id ? { ...r, dismissed: !r.dismissed } : r
    );
    await persistReminders(updated);
  };

  const handleDeleteReminder = async (id: string) => {
    const updated = reminders.filter((r) => r.id !== id);
    await persistReminders(updated);
    showToast("Reminder deleted");
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTargetJob) {
      showToast("Open a tracked or saved job first to add a reminder");
      return;
    }
    const trimmed = newReminderText.trim();
    if (!trimmed) return;
    const dateTime = newReminderDate || formatNowISO();
    const next: Reminder[] = [
      {
        id: `rem-${Date.now()}`,
        jobId: editTargetJob.id,
        type: "followup",
        date: dateTime,
        message: trimmed,
        dismissed: false,
      },
      ...reminders,
    ];
    setNewReminderText("");
    setNewReminderDate("");
    await persistReminders(next);
    showToast("Reminder added");
  };

  // Open full-page Options Dashboard (optionally focused on a specific job)
  const openOptionsDashboard = (jobId?: string) => {
    const baseUrl = chrome.runtime.getURL("src/options/index.html");
    const targetUrl = jobId
      ? `${baseUrl}?jobId=${encodeURIComponent(jobId)}`
      : baseUrl;
    chrome.tabs.create({ url: targetUrl });
    window.close();
  };

  const togglePopupTheme = async () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    sessionStorage.setItem("jt-theme", next);
    await chrome.storage.local.set({ theme: next, jt_theme: next });
  };

  // Helper to get status label for display
  const statusLabel = (status: JobStatus): string => {
    return (
      STATUS_CONFIG[status]?.label ||
      status.charAt(0).toUpperCase() + status.slice(1)
    );
  };

  /* ==========================================================================
     Inline job editor (shared by the capture-page duplicate view and the
     Recent tab's search results). Exposes every editable job field except
     documents, which stay dashboard-only.
     ========================================================================== */
  function renderJobEditor(job: JobApplication): React.ReactNode {
    return (
      <section className="popup-duplicate-card" aria-label="Tracked Job">
        <div className="popup-duplicate-top">
          <span className="popup-duplicate-badge">
            <span className="popup-duplicate-dot" />
            {activeTab === "recent" ? "Editing" : "Already Tracked"}
          </span>
          <span className="popup-duplicate-date">
            Saved {formatDate(job.appliedDate)}
          </span>
        </div>

        <div className="jt-field-row">
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-position">
              Role Title
            </label>
            <input
              id="jt-edit-position"
              className="jt-input"
              value={dupPosition}
              onChange={(e) => setDupPosition(e.target.value)}
            />
          </div>
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-company">
              Company
            </label>
            <input
              id="jt-edit-company"
              className="jt-input"
              value={dupCompany}
              onChange={(e) => setDupCompany(e.target.value)}
            />
          </div>
        </div>

        <div className="jt-field">
          <label className="jt-label" htmlFor="jt-edit-url">
            Posting URL
          </label>
          <input
            id="jt-edit-url"
            className="jt-input jt-input--mono"
            type="url"
            placeholder="https://..."
            value={dupUrl}
            onChange={(e) => setDupUrl(e.target.value)}
          />
        </div>

        <div className="jt-field">
          <span className="jt-label">Update Stage</span>
          <div className="jt-stage-chips">
            {PIPELINE_STAGES.map((stage) => (
              <button
                key={stage}
                type="button"
                aria-pressed={job.status === stage}
                className={`jt-stage-chip ${job.status === stage ? "is-active" : ""}`}
                onClick={() => handleUpdateStatus(job.id, stage)}
              >
                {statusLabel(stage)}
              </button>
            ))}
          </div>
        </div>

        <div className="popup-edit-grid">
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-location">
              Location
            </label>
            <input
              id="jt-edit-location"
              className="jt-input"
              placeholder="City, Country / Remote"
              value={dupLocation}
              onChange={(e) => setDupLocation(e.target.value)}
            />
          </div>
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-source">
              Source
            </label>
            <select
              id="jt-edit-source"
              className="jt-select"
              value={dupSource}
              onChange={(e) => setDupSource(e.target.value as JobSource)}
            >
              {Object.entries(SOURCE_CONFIG).map(([key, config]) => (
                <option key={key} value={key}>
                  {config.label}
                </option>
              ))}
            </select>
          </div>
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-salary">
              Salary
            </label>
            <input
              id="jt-edit-salary"
              className="jt-input"
              placeholder="€140k – €185k"
              value={dupSalary}
              onChange={(e) => setDupSalary(e.target.value)}
            />
          </div>
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-currency">
              Currency
            </label>
            <select
              id="jt-edit-currency"
              className="jt-select"
              value={job.currency || "USD"}
              onChange={(e) =>
                updateJobCurrency(job.id, e.target.value as Currency)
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
            <DatePicker
              id="jt-edit-applied"
              value={dupAppliedDate || undefined}
              onChange={(v) => setDupAppliedDate(v ?? "")}
              label="Applied Date"
              placeholder="Select date"
            />
          </div>
          <div className="jt-field">
            <DateTimePicker
              id="jt-edit-followup"
              value={dupFollowUpDate || undefined}
              onChange={(v) => setDupFollowUpDate(v ?? "")}
              label="Follow-Up Date & Time"
              placeholder="Select date & time"
            />
          </div>
          <div className="jt-field">
            <DateTimePicker
              id="jt-edit-interview-date"
              value={dupInterviewDate || undefined}
              onChange={(v) => setDupInterviewDate(v ?? "")}
              label="Next Interview Date"
              placeholder="Select date & time"
            />
          </div>
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-contact-person">
              Contact Person
            </label>
            <input
              id="jt-edit-contact-person"
              className="jt-input"
              placeholder="Recruiter / Hiring Manager"
              value={dupContactPerson}
              onChange={(e) => setDupContactPerson(e.target.value)}
            />
          </div>
          <div className="jt-field">
            <label className="jt-label" htmlFor="jt-edit-contact-email">
              Contact Email
            </label>
            <input
              id="jt-edit-contact-email"
              className="jt-input"
              type="email"
              placeholder="recruiter@company.com"
              value={dupContactEmail}
              onChange={(e) => setDupContactEmail(e.target.value)}
            />
          </div>
        </div>

        {/* Tags */}
        <div className="jt-field">
          <span className="jt-label">Tags</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginBottom: "6px" }}>
            {dupTags.map((tag) => (
              <span key={tag} className="jt-tag">
                {tag}
                <button
                  type="button"
                  aria-label={`Remove tag ${tag}`}
                  onClick={() => handleRemoveDupTag(tag)}
                >
                  <XIcon size={14} strokeWidth={2} />
                </button>
              </span>
            ))}
          </div>
          <form onSubmit={handleAddDupTag} style={{ display: "flex", gap: "6px" }}>
            <input
              name="newTag"
              type="text"
              className="jt-input"
              placeholder="+ Add tag"
              value={newDupTag}
              onChange={(e) => setNewDupTag(e.target.value)}
              style={{ flex: 1 }}
            />
            <button type="submit" className="jt-btn jt-btn--sm">
              Add
            </button>
          </form>
        </div>

        {/* Interviews */}
        <div className="jt-field">
          <span className="jt-label">
            Interviews
            {editInterviews.length > 0 && (
              <span className="jt-label-hint"> {editInterviews.length} scheduled</span>
            )}
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {editInterviews.map((interview) => (
              <div key={interview.id} className="popup-interview-row">
                {editingInterviewId === interview.id ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <div className="jt-field-row">
                      <div className="jt-field">
                        <label
                          className="jt-label"
                          htmlFor={`jt-int-title-${interview.id}`}
                        >
                          Title
                        </label>
                        <input
                          id={`jt-int-title-${interview.id}`}
                          className="jt-input"
                          value={editInterviewDraft.title || interview.title}
                          onChange={(e) =>
                            setEditInterviewDraft((prev) => ({
                              ...prev,
                              title: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="jt-field">
                        <DateTimePicker
                          id={`jt-int-date-${interview.id}`}
                          value={editInterviewDraft.date || interview.date}
                          onChange={(v) =>
                            setEditInterviewDraft((prev) => ({ ...prev, date: v }))
                          }
                          label="Date & Time"
                          placeholder="Select date & time"
                        />
                      </div>
                    </div>
                    <div className="jt-field-row">
                      <div className="jt-field">
                        <label
                          className="jt-label"
                          htmlFor={`jt-int-interviewer-${interview.id}`}
                        >
                          Interviewer
                        </label>
                        <input
                          id={`jt-int-interviewer-${interview.id}`}
                          className="jt-input"
                          value={
                            editInterviewDraft.interviewer ||
                            interview.interviewer ||
                            ""
                          }
                          onChange={(e) =>
                            setEditInterviewDraft((prev) => ({
                              ...prev,
                              interviewer: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="jt-field">
                        <label
                          className="jt-label"
                          htmlFor={`jt-int-location-${interview.id}`}
                        >
                          Location / Link
                        </label>
                        <input
                          id={`jt-int-location-${interview.id}`}
                          className="jt-input jt-input--mono"
                          value={
                            editInterviewDraft.locationOrLink ||
                            interview.locationOrLink ||
                            ""
                          }
                          onChange={(e) =>
                            setEditInterviewDraft((prev) => ({
                              ...prev,
                              locationOrLink: e.target.value,
                            }))
                          }
                        />
                      </div>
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
                        onClick={() => {
                          setEditingInterviewId(null);
                          setEditInterviewDraft({});
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="popup-interview-card">
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="popup-interview-title jt-truncate">
                        {interview.title}
                      </div>
                      <div className="popup-interview-meta jt-truncate">
                        {formatDateTime(interview.date)}
                        {interview.interviewer
                          ? ` · ${interview.interviewer}`
                          : ""}
                        {interview.durationMinutes
                          ? ` · ${interview.durationMinutes} min`
                          : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="jt-btn jt-btn--ghost jt-btn--sm"
                      title="Edit interview"
                      onClick={() => {
                        setEditingInterviewId(interview.id);
                        setEditInterviewDraft({
                          title: interview.title,
                          date: interview.date,
                          durationMinutes: interview.durationMinutes,
                          locationOrLink: interview.locationOrLink,
                          interviewer: interview.interviewer,
                          notes: interview.notes,
                        });
                      }}
                    >
                      <EditIcon size={14} strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      className="jt-btn jt-btn--ghost jt-btn--sm"
                      title="Delete interview"
                      onClick={() => handleDeleteInterview(interview.id)}
                    >
                      <XIcon size={14} strokeWidth={2} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {editingInterviewId === null && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                marginTop: "6px",
              }}
            >
              <div className="jt-field-row">
                <div className="jt-field">
                  <label className="jt-label" htmlFor="jt-new-int-title">
                    Title
                  </label>
                  <input
                    id="jt-new-int-title"
                    className="jt-input"
                    placeholder="e.g. Technical screen"
                    value={editInterviewDraft.title || ""}
                    onChange={(e) =>
                      setEditInterviewDraft((prev) => ({
                        ...prev,
                        title: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="jt-field">
                  <DateTimePicker
                    id="jt-new-int-date"
                    value={editInterviewDraft.date || undefined}
                    onChange={(v) =>
                      setEditInterviewDraft((prev) => ({ ...prev, date: v }))
                    }
                    label="Date & Time"
                    placeholder="Select date & time"
                  />
                </div>
              </div>
              <div className="jt-field-row">
                <div className="jt-field">
                  <label
                    className="jt-label"
                    htmlFor="jt-new-int-interviewer"
                  >
                    Interviewer
                  </label>
                  <input
                    id="jt-new-int-interviewer"
                    className="jt-input"
                    placeholder="Recruiter name"
                    value={editInterviewDraft.interviewer || ""}
                    onChange={(e) =>
                      setEditInterviewDraft((prev) => ({
                        ...prev,
                        interviewer: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="jt-field">
                  <label className="jt-label" htmlFor="jt-new-int-location">
                    Location / Link
                  </label>
                  <input
                    id="jt-new-int-location"
                    className="jt-input jt-input--mono"
                    placeholder="meet link or office"
                    value={editInterviewDraft.locationOrLink || ""}
                    onChange={(e) =>
                      setEditInterviewDraft((prev) => ({
                        ...prev,
                        locationOrLink: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
              <button
                type="button"
                className="jt-btn jt-btn--sm"
                onClick={handleAddInterview}
                disabled={!editInterviewDraft.title || !editInterviewDraft.date}
              >
                + Add Interview
              </button>
            </div>
          )}
        </div>

        {/* Snippet */}
        <div className="jt-field">
          <label className="jt-label" htmlFor="jt-edit-snippet">
            Snippet
          </label>
          <textarea
            id="jt-edit-snippet"
            className="jt-textarea"
            style={{ minHeight: "48px" }}
            value={dupSnippet}
            placeholder="Highlighted requirements from the posting..."
            onChange={(e) => setDupSnippet(e.target.value)}
          />
        </div>

        {/* Notes */}
        <div className="jt-field">
          <label className="jt-label" htmlFor="jt-edit-notes">
            <span>Quick Notes</span>
            <span className="jt-label-hint">Saved with Save All</span>
          </label>
          <textarea
            id="jt-edit-notes"
            className="jt-textarea"
            style={{ minHeight: "54px" }}
            value={duplicateNotes}
            placeholder="Interview prep, recruiter name, key stack..."
            onChange={(e) => setDuplicateNotes(e.target.value)}
          />
        </div>

        {/* Checklist */}
        <div className="jt-field">
          <span className="jt-label">Checklist</span>
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {(job.checklist || []).map((item) => (
              <label
                key={item.id}
                className={`jt-checklist-item ${item.done ? "is-done" : ""}`}
                style={{ display: "flex", alignItems: "center", gap: "6px" }}
              >
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={() => handleToggleDupChecklistItem(item.id)}
                />
                <span
                  style={{
                    textDecoration: item.done ? "line-through" : "none",
                    color: item.done
                      ? "var(--text-muted)"
                      : "var(--text-primary)",
                    flex: 1,
                  }}
                >
                  {item.text}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${item.text}`}
                  onClick={() => handleRemoveDupChecklistItem(item.id)}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "var(--color-danger-fg)",
                    padding: 0,
                    fontSize: "12px",
                  }}
                >
                  <XIcon size={14} strokeWidth={2} />
                </button>
              </label>
            ))}
          </div>
          <form
            onSubmit={handleAddDupChecklistItem}
            style={{ display: "flex", gap: "6px", marginTop: "6px" }}
          >
            <input
              name="newCheck"
              type="text"
              className="jt-input"
              placeholder="+ Add checklist item..."
              value={newDupCheckText}
              onChange={(e) => setNewDupCheckText(e.target.value)}
              style={{ flex: 1 }}
            />
            <button type="submit" className="jt-btn jt-btn--sm">
              Add
            </button>
          </form>
        </div>

        <div className="popup-duplicate-actions">
          <button
            type="button"
            className="jt-btn jt-btn--primary jt-btn--sm"
            style={{ flex: 1 }}
            onClick={() => openOptionsDashboard(job.id)}
          >
            Open in Dashboard ↗
          </button>
          <button
            type="button"
            className="jt-btn jt-btn--sm"
            onClick={handleSaveEditedJob}
          >
            Save All
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="popup-shell">
      {/* Header */}
      <header className="popup-header">
        <div className="popup-brand">
          <BrandIcon size={32} />
          <span className="popup-brand-title">Job Tracker</span>
        </div>

        <div className="popup-header-actions">
          <button
            type="button"
            className="jt-btn jt-btn--ghost jt-btn--icon"
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            aria-label="Toggle color theme"
            onClick={togglePopupTheme}
          >
            {theme === "dark" ? (
              <Sun size={16} strokeWidth={2} />
            ) : (
              <Moon size={16} strokeWidth={2} />
            )}
          </button>
          <button
            type="button"
            className="jt-btn jt-btn--sm"
            onClick={() => openOptionsDashboard(existingJob?.id)}
          >
            Dashboard ↗
          </button>
        </div>
      </header>

      {/* Main Body */}
      <main className="popup-body">
        {/* Segmented Tab Switcher */}
        <div className="jt-segmented" role="tablist" aria-label="Popup Views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "capture"}
            className={`jt-segmented-btn ${activeTab === "capture" ? "is-active" : ""}`}
            onClick={() => setActiveTab("capture")}
          >
            {existingJob ? "Current Page ●" : "Capture Page"}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "recent"}
            className={`jt-segmented-btn ${activeTab === "recent" ? "is-active" : ""}`}
            onClick={() => setActiveTab("recent")}
          >
            Recent ({jobs.length})
          </button>
        </div>

        {/* TAB 1: Capture Page or Duplicate URL Detection Card */}
        {activeTab === "capture" && (
          <>
            {editTargetJob ? renderJobEditor(editTargetJob) : (

              <form ref={formRef} className="popup-form">
                <div className="jt-field">
                  <label className="jt-label" htmlFor="jt-cap-title">
                    Role Title
                  </label>
                  <input
                    id="jt-cap-title"
                    className="jt-input"
                    type="text"
                    placeholder="e.g. Staff Full-Stack Engineer"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="jt-field-row">
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-company">
                      Company
                    </label>
                    <input
                      id="jt-cap-company"
                      className="jt-input"
                      type="text"
                      placeholder="e.g. Scento"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      required
                    />
                  </div>
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-salary">
                      Salary <span className="jt-label-hint">Optional</span>
                    </label>
                    <input
                      id="jt-cap-salary"
                      className="jt-input"
                      type="text"
                      placeholder="€140k – €185k"
                      value={salary}
                      onChange={(e) => setSalary(e.target.value)}
                    />
                  </div>
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-currency">
                      Currency
                    </label>
                    <select
                      id="jt-cap-currency"
                      className="jt-select"
                      value={currency}
                      onChange={(e) =>
                        setCurrency(e.target.value as Currency)
                      }
                    >
                      {SUPPORTED_CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>
                          {CURRENCY_LABELS[cur]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="jt-field-row">
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-location">
                      Location
                    </label>
                    <input
                      id="jt-cap-location"
                      className="jt-input"
                      placeholder="e.g. Remote / Berlin"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                    />
                  </div>
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-source">
                      Source
                    </label>
                    <select
                      id="jt-cap-source"
                      className="jt-select"
                      value={source}
                      onChange={(e) => setSource(e.target.value as JobSource)}
                    >
                      {Object.entries(SOURCE_CONFIG).map(([key, config]) => (
                        <option key={key} value={key}>
                          {config.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="jt-field-row">
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-contact-person">
                      Contact Person
                    </label>
                    <input
                      id="jt-cap-contact-person"
                      className="jt-input"
                      placeholder="Recruiter / Hiring Manager"
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                    />
                  </div>
                  <div className="jt-field">
                    <label className="jt-label" htmlFor="jt-cap-contact-email">
                      Contact Email
                    </label>
                    <input
                      id="jt-cap-contact-email"
                      type="email"
                      className="jt-input"
                      placeholder="recruiter@company.com"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="jt-field">
                  <DateTimePicker
                    id="jt-cap-followup"
                    value={followUpDate}
                    onChange={(v) => setFollowUpDate(v ?? "")}
                    label="Follow-Up Date & Time"
                    placeholder="Select date & time"
                  />
                </div>

                <div className="jt-field">
                  <span className="jt-label">Tags</span>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "4px",
                      marginBottom: "6px",
                    }}
                  >
                    {tags.map((tag) => (
                      <span
                        key={tag}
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
                          onClick={() => {
                            setTags((prev) => prev.filter((t) => t !== tag));
                          }}
                          style={{
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            color: "inherit",
                            padding: 0,
                            lineHeight: 1,
                            fontSize: "10px",
                          }}
                        >
                          <XIcon size={14} strokeWidth={2} />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <input
                      name="newTag"
                      type="text"
                      className="jt-input"
                      placeholder="+ Add tag"
                      value={newTag}
                      onChange={(e) => setNewTag(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <button
                      type="button"
                      className="jt-btn jt-btn--sm"
                      onClick={() => {
                        const tag = newTag.trim();
                        if (tag && !tags.includes(tag)) {
                          setTags((prev) => [...prev, tag]);
                          setNewTag("");
                        }
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="jt-field">
                  <label className="jt-label" htmlFor="jt-cap-url">
                    Posting URL
                  </label>
                  <input
                    id="jt-cap-url"
                    className="jt-input jt-input--mono"
                    type="url"
                    placeholder="https://..."
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    required
                  />
                </div>

                <div className="jt-field">
                  <label className="jt-label" htmlFor="jt-cap-notes">
                    <span>Notes</span>
                  </label>
                  <textarea
                    id="jt-cap-notes"
                    className="jt-textarea"
                    style={{ minHeight: "52px" }}
                    placeholder="Remote policy, stack match, referral..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <div className="jt-field-row">
                  <button
                    type="button"
                    className="jt-btn jt-btn--slate jt-btn--full"
                    onClick={(e) => handleSaveNewJob(e, "wishlist")}
                  >
                    Add to Wishlist
                  </button>
                  <button
                    type="button"
                    className="jt-btn jt-btn--primary jt-btn--full"
                    onClick={(e) => handleSaveNewJob(e, "applied")}
                  >
                    Save to Tracker
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {/* TAB 2: Recent Saved Applications (with job search) */}
        {activeTab === "recent" && (
          <section className="popup-recent-list" aria-label="Recent Applications">
            <div className="popup-search-field">
              <input
                type="search"
                className="jt-input"
                placeholder="Search company, role, tag…"
                aria-label="Search tracked jobs"
                value={recentQuery}
                onChange={(e) => {
                  setRecentQuery(e.target.value);
                  setEditorJobId(null);
                }}
              />
            </div>

            {searchEditJob ? (
              <>
                <div className="popup-editor-head">
                  <button
                    type="button"
                    className="jt-btn jt-btn--ghost jt-btn--sm"
                    onClick={() => setEditorJobId(null)}
                  >
                    ← Back to results
                  </button>
                  <button
                    type="button"
                    className="jt-btn jt-btn--sm"
                    onClick={() => openOptionsDashboard(searchEditJob.id)}
                  >
                    Dashboard ↗
                  </button>
                </div>
                {renderJobEditor(searchEditJob)}
              </>
            ) : recentQuery.trim() ? (
              searchResults.length === 0 ? (
                <div className="jt-empty-state" style={{ padding: "24px 12px" }}>
                  <div className="jt-empty-title">No matches</div>
                  <div className="jt-empty-desc">
                    Nothing tracked matches “{recentQuery.trim()}”. Try another
                    company, role, or tag.
                  </div>
                </div>
              ) : (
                <div className="popup-recent-stack">
                  {searchResults.map((job) => (
                    <div key={job.id} className="popup-recent-card popup-recent-card--row">
                      <button
                        type="button"
                        className="popup-recent-select"
                        onClick={() => setEditorJobId(job.id)}
                      >
                        <div className="popup-recent-left">
                          <span className="jt-avatar">
                            {job.company.charAt(0)}
                          </span>
                          <div className="popup-recent-info">
                            <div className="popup-recent-title jt-truncate">
                              {job.position}
                            </div>
                            <div className="popup-recent-meta jt-truncate">
                              {job.company} ·{" "}
                              <span className="jt-mono">
                                {formatDate(job.appliedDate)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <span className="jt-pill" data-status={job.status}>
                          <span className="jt-pill-dot" />
                          {statusLabel(job.status)}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="jt-btn jt-btn--ghost jt-btn--sm"
                        title="Open in dashboard"
                        onClick={() => openOptionsDashboard(job.id)}
                      >
                        ↗
                      </button>
                    </div>
                  ))}
                </div>
              )
            ) : jobs.length === 0 ? (
              <div className="jt-empty-state" style={{ padding: "24px 12px" }}>
                <div className="jt-empty-title">No roles saved yet</div>
                <div className="jt-empty-desc">
                  Open any job posting and capture it from the first tab or
                  right-click menu.
                </div>
              </div>
            ) : (
              <div className="popup-recent-stack">
                {jobs.slice(0, 6).map((job) => (
                  <div key={job.id} className="popup-recent-card popup-recent-card--row">
                    <button
                      type="button"
                      className="popup-recent-select"
                      onClick={() => setEditorJobId(job.id)}
                    >
                      <div className="popup-recent-left">
                        <span className="jt-avatar">
                          {job.company.charAt(0)}
                        </span>
                        <div className="popup-recent-info">
                          <div className="popup-recent-title jt-truncate">
                            {job.position}
                          </div>
                          <div className="popup-recent-meta jt-truncate">
                            {job.company} ·{" "}
                            <span className="jt-mono">
                              {formatDate(job.appliedDate)}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="jt-pill" data-status={job.status}>
                        <span className="jt-pill-dot" />
                        {statusLabel(job.status)}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="jt-btn jt-btn--ghost jt-btn--sm"
                      title="Open in dashboard"
                      onClick={() => openOptionsDashboard(job.id)}
                    >
                      ↗
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Bottom Reminders (per job) */}
        <section className="popup-reminders" aria-label="Reminders">
          <div className="popup-section-caption">
            <span>Reminders</span>
            <span className="jt-mono">
              {reminders.filter((r) => !r.dismissed).length} open
            </span>
          </div>

          {/* Job context for reminders */}
          {editTargetJob && (
            <div style={{ padding: "4px 8px", marginBottom: "6px" }}>
              <span
                className="jt-mono"
                style={{
                  fontSize: "var(--text-xs)",
                  color: "var(--text-muted)",
                }}
              >
                Reminders for {editTargetJob.company} — {editTargetJob.position}
              </span>
            </div>
          )}

          {editTargetJob
            ? reminders
                .filter((r) => r.jobId === editTargetJob.id)
                .slice(0, 5)
                .map((item) => (
                  <div
                    key={item.id}
                    className={`jt-reminder-item ${item.dismissed ? "is-dismissed" : ""}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "6px 8px",
                      borderRadius: "var(--radius-md)",
                      backgroundColor: item.dismissed
                        ? "var(--bg-subtle)"
                        : "var(--bg-surface)",
                      border: "1px solid var(--border-subtle)",
                      marginBottom: "4px",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={item.dismissed}
                      onChange={() => handleToggleReminder(item.id)}
                      style={{ marginTop: "2px" }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        className="jt-mono"
                        style={{
                          fontSize: "var(--text-xs)",
                          color: "var(--text-muted)",
                        }}
                      >
                        {item.type === "interview" ? "Interview" : "Follow-up"}{" "}
                        • {formatDateTime(item.date)}
                      </div>
                      <div
                        className="jt-truncate"
                        style={{
                          textDecoration: item.dismissed
                            ? "line-through"
                            : "none",
                          color: item.dismissed
                            ? "var(--text-muted)"
                            : "var(--text-primary)",
                        }}
                      >
                        {item.message}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteReminder(item.id)}
                      style={{
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        color: "var(--color-danger-fg)",
                        padding: 0,
                        fontSize: "12px",
                      }}
                    >
                      <XIcon size={14} strokeWidth={2} />
                    </button>
                  </div>
                ))
            : null}

          <form className="popup-reminder-add" onSubmit={handleAddReminder}>
            <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
              <input
                type="text"
                className="jt-input"
                placeholder="+ Add reminder..."
                value={newReminderText}
                onChange={(e) => setNewReminderText(e.target.value)}
                style={{ flex: 1 }}
              />
              <div style={{ maxWidth: "202px", flexShrink: 0 }}>
                <DateTimePicker
                  value={newReminderDate}
                  onChange={(v) => setNewReminderDate(v ?? "")}
                  placeholder="Select date & time"
                />
              </div>
              <button type="submit" className="jt-btn jt-btn--sm">
                Add
              </button>
            </div>
          </form>
        </section>
      </main>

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
   Date Picker Overflow Fix — JavaScript fallback for Firefox/older browsers
   Native date pickers render outside the extension document on Firefox,
   so we need to prevent the popup from clipping them.
   ========================================================================== */
function setupDatePickerOverflowFix(): void {
  const selector =
    'input[type="date"], input[type="datetime-local"], input[type="time"]';
  const containers = [
    document.documentElement,
    document.body,
    document.querySelector(".popup-shell"),
    document.querySelector(".popup-body"),
  ].filter(Boolean) as HTMLElement[];

  function setOverflow(visible: boolean): void {
    for (const container of containers) {
      if (container) {
        container.style.overflow = visible ? "visible" : "";
      }
    }
  }

  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target as HTMLElement;
      if (target.matches(selector)) {
        setOverflow(true);
      }
    },
    true
  );

  document.addEventListener(
    "focusout",
    (e) => {
      const target = e.target as HTMLElement;
      if (target.matches(selector)) {
        // Check if any date/time input is still focused
        const stillFocused = document.querySelector(selector + ":focus");
        if (!stillFocused) {
          setOverflow(false);
        }
      }
    },
    true
  );
}

setupDatePickerOverflowFix();

/* ==========================================================================
   Mount Root
   ========================================================================== */
const rootElement = document.getElementById("root") || document.body;
createRoot(rootElement).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>
);
