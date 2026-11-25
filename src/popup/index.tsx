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
  type JobApplication,
  type JobStatus,
} from "@shared/types";
import type { Reminder } from "@shared/storage";
import "./styles.css";

/* ==========================================================================
   Type Aliases & Constants (UI-specific, not data shape)
   ========================================================================== */
type ThemeMode = "light" | "dark" | "system";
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
  tabUrl: string,
): { title: string; company: string } {
  const cleaned = tabTitle
    .replace(
      /\s*\|\s*(LinkedIn|Wellfound|Greenhouse|Lever|Ashby|Workable|Indeed|Glassdoor).*$/i,
      "",
    )
    .replace(
      /\s*-\s*(LinkedIn|Wellfound|Greenhouse|Lever|Ashby|Workable|Indeed|Glassdoor).*$/i,
      "",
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
  return new Date().toISOString().slice(0, 10);
}

/* ==========================================================================
   Concept B Brand Mark SVG
   ========================================================================== */
const BrandIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
    <rect x="4" y="4" width="120" height="120" rx="26" fill="#232B32" />
    <path d="M28 20 H68 L86 38 V98 H28 Z" fill="#F1F5F9" />
    <path d="M68 20 V38 H86 Z" fill="#CBD5E1" />
    <circle cx="82" cy="84" r="29" fill="#232B32" />
    <circle
      cx="82"
      cy="84"
      r="22"
      fill="#232B32"
      stroke="#10B981"
      strokeWidth="7"
    />
    <path
      d="M71 84.5 L79 92.5 L95 75"
      fill="none"
      stroke="#10B981"
      strokeWidth="7.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/* ==========================================================================
   Popup Application Component
   ========================================================================== */
const PopupApp: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PopupTab>("capture");
  const [jobs, setJobs] = useState<JobApplication[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [newReminderText, setNewReminderText] = useState("");
  const [theme, setTheme] = useState<ThemeMode>("light");

  // Capture form state
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [salary, setSalary] = useState("");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [duplicateNotes, setDuplicateNotes] = useState("");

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
        const allStorage = await chrome.storage.local.get(null);
        if (!isMounted) return;

        const rawJobs = Array.isArray(allStorage.jobApplications)
          ? allStorage.jobApplications
          : [];
        setJobs(rawJobs as JobApplication[]);

        const rawReminders = Array.isArray(allStorage.reminders)
          ? allStorage.reminders
          : [];
        setReminders(rawReminders as Reminder[]);

        const storedTheme = (allStorage.theme || allStorage.jt_theme) as
          ThemeMode | undefined;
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
      areaName: string,
    ) => {
      if (areaName !== "local") return;
      if (changes.theme?.newValue)
        setTheme(changes.theme.newValue as ThemeMode);
      if (changes.jt_theme?.newValue)
        setTheme(changes.jt_theme.newValue as ThemeMode);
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

  useEffect(() => {
    if (existingJob) {
      setDuplicateNotes(existingJob.notes || "");
    }
  }, [existingJob]);

  const persistJobs = useCallback(async (nextJobs: JobApplication[]) => {
    setJobs(nextJobs);
    await chrome.storage.local.set({ jobApplications: nextJobs });
  }, []);

  const persistReminders = useCallback(async (nextReminders: Reminder[]) => {
    setReminders(nextReminders);
    await chrome.storage.local.set({ reminders: nextReminders });
  }, []);

  // Save a brand-new job application
  const handleSaveNewJob = async (
    e: React.FormEvent,
    status: JobStatus = "applied"
  ) => {
    e.preventDefault();
    if (!title.trim() || !company.trim() || !url.trim()) return;

    const now = formatTodayISO();
    const newEntry: JobApplication = {
      id: `job-${Date.now()}`,
      company: company.trim(),
      position: title.trim(),
      url: url.trim(),
      salaryRange: salary.trim() || undefined,
      status: status,
      appliedDate: now,
      updatedDate: now,
      notes: notes.trim() || undefined,
      checklist: [
        {
          id: `chk-${Date.now()}-1`,
          text: "Tailor resume & submit application",
          done: false,
        },
      ],
    };

    await persistJobs([newEntry, ...jobs]);
    showToast(`Saved ${newEntry.company} — ${newEntry.position}`);
  };

  // Update status of an already-tracked job
  const handleUpdateStatus = async (jobId: string, nextStatus: JobStatus) => {
    const now = formatTodayISO();
    const updated = jobs.map((j) =>
      j.id === jobId ? { ...j, status: nextStatus, updatedDate: now } : j,
    );
    await persistJobs(updated);
    showToast(`Stage updated to ${STATUS_CONFIG[nextStatus].label}`);
  };

  // Save quick notes on an already-tracked job
  const handleSaveDuplicateNotes = async () => {
    if (!existingJob) return;
    const now = formatTodayISO();
    const updated = jobs.map((j) =>
      j.id === existingJob.id
        ? { ...j, notes: duplicateNotes.trim(), updatedDate: now }
        : j,
    );
    await persistJobs(updated);
    showToast("Notes updated");
  };

  // Follow-up checklist handlers
  const handleToggleReminder = async (id: string) => {
    const updated = reminders.map((r) =>
      r.id === id ? { ...r, dismissed: !r.dismissed } : r,
    );
    await persistReminders(updated);
  };

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newReminderText.trim();
    if (!trimmed) return;
    const now = formatTodayISO();
    const next: Reminder[] = [
      {
        id: `rem-${Date.now()}`,
        jobId: existingJob?.id,
        type: "followup",
        date: now,
        message: trimmed,
        dismissed: false,
      },
      ...reminders,
    ];
    setNewReminderText("");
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
  };

  const togglePopupTheme = async () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setTheme(next);
    await chrome.storage.local.set({ theme: next, jt_theme: next });
  };

  // Helper to get status label for display
  const statusLabel = (status: JobStatus): string => {
    return STATUS_CONFIG[status]?.label || status.charAt(0).toUpperCase() + status.slice(1);
  };

  return (
    <div className="popup-shell">
      {/* Header */}
      <header className="popup-header">
        <div className="popup-brand">
          <BrandIcon size={20} />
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
            {theme === "dark" ? "☀" : "☾"}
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
            {existingJob ? (
              <section
                className="popup-duplicate-card"
                aria-label="Already Tracked Job"
              >
                <div className="popup-duplicate-top">
                  <span className="popup-duplicate-badge">
                    <span className="popup-duplicate-dot" />
                    Already Tracked
                  </span>
                  <span className="popup-duplicate-date">
                    Saved {existingJob.appliedDate}
                  </span>
                </div>

                <div>
                  <div className="popup-duplicate-role">
                    {existingJob.position}
                  </div>
                  <div className="popup-duplicate-company">
                    {existingJob.company}
                    {existingJob.salaryRange
                      ? ` · ${existingJob.salaryRange}`
                      : ""}
                  </div>
                </div>

                <div className="jt-field">
                  <span className="jt-label">Update Stage</span>
                  <div className="jt-stage-chips">
                    {PIPELINE_STAGES.map((stage) => (
                      <button
                        key={stage}
                        type="button"
                        aria-pressed={existingJob.status === stage}
                        className={`jt-stage-chip ${existingJob.status === stage ? "is-active" : ""}`}
                        onClick={() =>
                          handleUpdateStatus(existingJob.id, stage)
                        }
                      >
                        {statusLabel(stage)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="jt-field">
                  <label className="jt-label" htmlFor="jt-dup-notes">
                    <span>Quick Notes</span>
                    <span className="jt-label-hint">Auto-saves on blur</span>
                  </label>
                  <textarea
                    id="jt-dup-notes"
                    className="jt-textarea"
                    style={{ minHeight: "54px" }}
                    value={duplicateNotes}
                    placeholder="Interview prep, recruiter name, key stack..."
                    onChange={(e) => setDuplicateNotes(e.target.value)}
                    onBlur={handleSaveDuplicateNotes}
                  />
                </div>

                <div className="popup-duplicate-actions">
                  <button
                    type="button"
                    className="jt-btn jt-btn--primary jt-btn--sm"
                    style={{ flex: 1 }}
                    onClick={() => openOptionsDashboard(existingJob.id)}
                  >
                    Open in Reader ↗
                  </button>
                  <button
                    type="button"
                    className="jt-btn jt-btn--sm"
                    onClick={handleSaveDuplicateNotes}
                  >
                    Save Note
                  </button>
                </div>
              </section>
            ) : (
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
                    <span className="jt-label-hint">Press Enter to save</span>
                  </label>
                  <textarea
                    id="jt-cap-notes"
                    className="jt-textarea"
                    style={{ minHeight: "52px" }}
                    placeholder="Remote policy, stack match, referral..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        formRef.current?.requestSubmit();
                      }
                    }}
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

        {/* TAB 2: Recent Saved Applications */}
        {activeTab === "recent" && (
          <section
            className="popup-recent-list"
            aria-label="Recent Applications"
          >
            {jobs.length === 0 ? (
              <div className="jt-empty-state" style={{ padding: "24px 12px" }}>
                <div className="jt-empty-title">No roles saved yet</div>
                <div className="jt-empty-desc">
                  Open any job posting and capture it from the first tab or
                  right-click menu.
                </div>
              </div>
            ) : (
              jobs.slice(0, 6).map((job) => (
                <button
                  key={job.id}
                  type="button"
                  className="popup-recent-card"
                  onClick={() => openOptionsDashboard(job.id)}
                >
                  <div className="popup-recent-left">
                    <span className="jt-avatar">{job.company.charAt(0)}</span>
                    <div className="popup-recent-info">
                      <div className="popup-recent-title jt-truncate">
                        {job.position}
                      </div>
                      <div className="popup-recent-meta jt-truncate">
                        {job.company} ·{" "}
                        <span className="jt-mono">{job.appliedDate}</span>
                      </div>
                    </div>
                  </div>
                  <span className="jt-pill" data-status={job.status}>
                    <span className="jt-pill-dot" />
                    {statusLabel(job.status)}
                  </span>
                </button>
              ))
            )}
          </section>
        )}

        {/* Bottom Follow-Up Checklist */}
        <section className="popup-reminders" aria-label="Follow-Up Checklist">
          <div className="popup-section-caption">
            <span>Follow-up Checklist</span>
            <span className="jt-mono">
              {reminders.filter((r) => !r.dismissed).length} open
            </span>
          </div>

          {reminders.slice(0, 3).map((item) => (
            <label
              key={item.id}
              className={`jt-checklist-item ${item.dismissed ? "is-done" : ""}`}
            >
              <input
                type="checkbox"
                checked={!item.dismissed}
                onChange={() => handleToggleReminder(item.id)}
              />
              <span className="jt-truncate">{item.message}</span>
            </label>
          ))}

          <form className="popup-reminder-add" onSubmit={handleAddReminder}>
            <input
              type="text"
              className="jt-input"
              placeholder="+ Add quick follow-up task..."
              value={newReminderText}
              onChange={(e) => setNewReminderText(e.target.value)}
            />
            <button type="submit" className="jt-btn jt-btn--sm">
              Add
            </button>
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
   Mount Root
   ========================================================================== */
const rootElement = document.getElementById("root") || document.body;
createRoot(rootElement).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>,
);
