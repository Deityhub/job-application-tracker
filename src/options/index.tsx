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
import {
  STATUS_CONFIG,
  STATUS_ORDER,
  type JobApplication,
  type JobStatus,
} from "@shared/types";
import "./styles.css";

/* ==========================================================================
   Type Aliases & Constants (UI-specific, not data shape)
   ========================================================================== */
type ThemeMode = "light" | "dark" | "system";
type SidebarSection = "all" | "interviews" | "snippets" | "settings";
type LayoutMode = "table" | "board";
type SortField = "company" | "position" | "status" | "appliedDate";

function formatTodayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/* ==========================================================================
   Concept B Brand Mark SVG
   ========================================================================== */
const BrandIcon: React.FC<{ size?: number }> = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
    <rect x="4" y="4" width="120" height="120" rx="26" fill="#232B32" />
    <path d="M30 22 H68 L84 38 V96 H30 Z" fill="#F1F5F9" />
    <path d="M57 22 H68 L84 38 V96 H57 Z" fill="#E2E8F0" />
    <path d="M68 22 V38 H84 Z" fill="#FFFFFF" />
    <circle cx="82" cy="84" r="27" fill="#232B32" />
    <circle
      cx="82"
      cy="84"
      r="21"
      fill="#232B32"
      stroke="#10B981"
      strokeWidth="6"
    />
    <path
      d="M72.5 84.5 L79.5 91.5 L94.5 75.5"
      fill="none"
      stroke="#10B981"
      strokeWidth="6.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/* ==========================================================================
   Options Dashboard Application Component
   ========================================================================== */
const OptionsApp: React.FC = () => {
  const [jobs, setJobs] = useState<JobApplication[]>([]);
  const [theme, setTheme] = useState<ThemeMode>("light");

  // Navigation, Layout, Filtering & Sorting
  const [activeNav, setActiveNav] = useState<SidebarSection>("all");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("table");
  const [statusFilter, setStatusFilter] = useState<"All" | JobStatus>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sortField, setSortField] = useState<SortField>("appliedDate");
  const [sortAsc, setSortAsc] = useState<boolean>(false);

  // Split-Pane Reader State
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [readerNotes, setReaderNotes] = useState<string>("");
  const [readerSnippet, setReaderSnippet] = useState<string>("");
  const [newCheckText, setNewCheckText] = useState<string>("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Inline "+ Add Role" Composer State
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newCompany, setNewCompany] = useState<string>("");
  const [newSalary, setNewSalary] = useState<string>("");
  const [newUrl, setNewUrl] = useState<string>("");

  // Kanban Drag-and-Drop State
  const [draggedJobId, setDraggedJobId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<JobStatus | null>(null);

  // Non-blocking Toast Banner
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
        const all = await chrome.storage.local.get(null);
        if (!isMounted) return;

        const rawJobs = Array.isArray(all.jobApplications)
          ? all.jobApplications
          : [];
        setJobs(rawJobs as JobApplication[]);

        const storedTheme = (all.theme || all.jt_theme) as
          ThemeMode | undefined;
        if (
          storedTheme === "light" ||
          storedTheme === "dark" ||
          storedTheme === "system"
        ) {
          setTheme(storedTheme);
        }

        // Open requested job from ?jobId=... or default to the first job
        const params = new URLSearchParams(window.location.search);
        const requestedId = params.get("jobId");
        if (
          requestedId &&
          rawJobs.some((j: JobApplication) => j.id === requestedId)
        ) {
          setSelectedJobId(requestedId);
        } else if (rawJobs.length > 0) {
          setSelectedJobId((rawJobs[0] as JobApplication).id);
        }
      } catch (err) {
        console.error("[JobTracker Options] Failed to load storage:", err);
      }
    }

    loadInitialData();

    // Live sync when jobs are saved from Popup or Content Script pill
    const handleStorageChange = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string,
    ) => {
      if (areaName !== "local") return;
      if (changes.jobApplications?.newValue) {
        setJobs(changes.jobApplications.newValue as JobApplication[]);
      }
      if (changes.theme?.newValue)
        setTheme(changes.theme.newValue as ThemeMode);
      if (changes.jt_theme?.newValue)
        setTheme(changes.jt_theme.newValue as ThemeMode);
    };

    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => {
      isMounted = false;
      chrome.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  const persistJobs = useCallback(async (nextJobs: JobApplication[]) => {
    setJobs(nextJobs);
    await chrome.storage.local.set({ jobApplications: nextJobs });
  }, []);

  // Selected job object for the split-pane reader
  const selectedJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) || null,
    [jobs, selectedJobId],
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

  // Upgrade 4: Keyboard-First Navigation (Cmd/Ctrl+K, /, Escape, ArrowUp/ArrowDown)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName || "";
      const isTyping =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "/" && !isTyping) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (isTyping && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        } else if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else if (isAddOpen) {
          setIsAddOpen(false);
        } else if (selectedJobId) {
          setSelectedJobId(null);
        }
        return;
      }

      if (
        !isTyping &&
        (e.key === "ArrowDown" || e.key === "ArrowUp") &&
        filteredJobs.length > 0
      ) {
        e.preventDefault();
        const currentIndex = filteredJobs.findIndex(
          (j) => j.id === selectedJobId,
        );
        if (e.key === "ArrowDown") {
          const nextIdx =
            currentIndex < filteredJobs.length - 1 ? currentIndex + 1 : 0;
          setSelectedJobId(filteredJobs[nextIdx].id);
        } else {
          const prevIdx =
            currentIndex > 0 ? currentIndex - 1 : filteredJobs.length - 1;
          setSelectedJobId(filteredJobs[prevIdx].id);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [confirmDeleteId, isAddOpen, selectedJobId, filteredJobs]);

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

    const today = formatTodayISO();
    const created: JobApplication = {
      id: `job-${Date.now()}`,
      company: newCompany.trim(),
      position: newTitle.trim(),
      url: newUrl.trim() || "https://example.com",
      salaryRange: newSalary.trim() || undefined,
      status: "wishlist",
      appliedDate: today,
      updatedDate: today,
      notes: "",
      checklist: [
        {
          id: `chk-${Date.now()}-1`,
          text: "Tailor CV & submit application",
          done: false,
        },
      ],
      timeline: [
        {
          id: `tl-${Date.now()}-1`,
          label: "Added to Job Tracker",
          date: today,
        },
      ],
    };

    await persistJobs([created, ...jobs]);
    setSelectedJobId(created.id);
    setNewTitle("");
    setNewCompany("");
    setNewSalary("");
    setNewUrl("");
    setIsAddOpen(false);
    showToast(`Added ${created.company} — ${created.position}`);
  };

  const handleStageChange = async (jobId: string, nextStatus: JobStatus) => {
    const today = formatTodayISO();
    const updated = jobs.map((job) => {
      if (job.id !== jobId || job.status === nextStatus) return job;
      const existingTimeline = job.timeline || [
        {
          id: `tl-init-${job.id}`,
          label: "Saved to Job Tracker",
          date: job.appliedDate || today,
        },
      ];
      return {
        ...job,
        status: nextStatus,
        updatedDate: today,
        timeline: [
          {
            id: `tl-${Date.now()}`,
            label: `Moved to ${STATUS_CONFIG[nextStatus].label}`,
            date: today,
          },
          ...existingTimeline,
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
        : job,
    );
    await persistJobs(updated);
    if (!silent) showToast("Details & notes saved");
  };

  const handleToggleChecklistItem = async (jobId: string, itemId: string) => {
    const updated = jobs.map((job) => {
      if (job.id !== jobId) return job;
      const nextList = (job.checklist || []).map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item,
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
      text: newCheckText.trim(),
      done: false,
    };
    const updated = jobs.map((job) =>
      job.id === selectedJob.id
        ? { ...job, checklist: [...(job.checklist || []), newItem] }
        : job,
    );
    setNewCheckText("");
    await persistJobs(updated);
  };

  const handleDeleteJob = async (jobId: string) => {
    const target = jobs.find((j) => j.id === jobId);
    const remaining = jobs.filter((j) => j.id !== jobId);
    await persistJobs(remaining);
    setConfirmDeleteId(null);
    if (selectedJobId === jobId) {
      setSelectedJobId(remaining[0]?.id || null);
    }
    showToast(`Deleted ${target?.company || "role"}`);
  };

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    await chrome.storage.local.set({ theme: nextTheme, jt_theme: nextTheme });
    showToast(`Theme set to ${nextTheme}`);
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), jobs },
      null,
      2,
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
    [jobs],
  );
  const activeCount = useMemo(
    () => jobs.filter((j) => j.status !== "rejected").length,
    [jobs],
  );
  const snippetJobs = useMemo(
    () => jobs.filter((j) => Boolean(j.snippet && j.snippet.trim())),
    [jobs],
  );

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
    settings: {
      title: "Settings & Theme",
      subtitle: "Appearance tokens, backups, and keyboard shortcuts",
    },
  };

  // Helper to get status label for display
  const statusLabel = (status: JobStatus): string => {
    // status of `All` is selected in the nav
    return STATUS_CONFIG[status]?.label || status.charAt(0).toUpperCase() + status.slice(1);
  };

  return (
    <div className={`options-shell ${selectedJob ? "" : "is-reader-closed"}`}>
      {/* ====================================================================
          1. Persistent Left Navigation Sidebar
          ==================================================================== */}
      <aside className="options-sidebar" aria-label="Workspace Navigation">
        <div className="sidebar-top">
          <div className="sidebar-brand">
            <div className="sidebar-brand-left">
              <BrandIcon size={22} />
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
              {theme === "dark" ? "☀" : "☾"}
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
                <span className="sidebar-nav-icon" aria-hidden="true">
                  ▤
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
                <span className="sidebar-nav-icon" aria-hidden="true">
                  ◈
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
                <span className="sidebar-nav-icon" aria-hidden="true">
                  ❝
                </span>
                <span>Saved Snippets</span>
              </span>
              <span className="sidebar-nav-count">{snippetJobs.length}</span>
            </button>

            <button
              type="button"
              className={`sidebar-nav-item ${activeNav === "settings" ? "is-active" : ""}`}
              onClick={() => setActiveNav("settings")}
            >
              <span className="sidebar-nav-label">
                <span className="sidebar-nav-icon" aria-hidden="true">
                  ⚙
                </span>
                <span>Settings & Theme</span>
              </span>
            </button>
          </nav>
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
      </aside>

      {/* ====================================================================
          2. Center Main Workspace Pane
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
                    ⌕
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
          </div>
        </header>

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
              <span>
                <kbd className="jt-kbd">↑</kbd> <kbd className="jt-kbd">↓</kbd>{" "}
                navigate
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
                  Capture roles directly from LinkedIn, Wellfound, or Greenhouse
                  using the toolbar icon or floating page pill, or click{" "}
                  <strong>+ Add Role</strong> above.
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
                        Company{" "}
                        {sortField === "company" ? (sortAsc ? "↑" : "↓") : "↕"}
                      </th>
                      <th onClick={() => handleSort("position")}>
                        Role{" "}
                        {sortField === "position" ? (sortAsc ? "↑" : "↓") : "↕"}
                      </th>
                      <th onClick={() => handleSort("status")}>
                        Stage{" "}
                        {sortField === "status" ? (sortAsc ? "↑" : "↓") : "↕"}
                      </th>
                      <th onClick={() => handleSort("appliedDate")}>
                        Date Saved{" "}
                        {sortField === "appliedDate"
                          ? sortAsc
                            ? "↑"
                            : "↓"
                          : "↕"}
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
                        onClick={() => setSelectedJobId(job.id)}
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
                          <div className="table-role-title">{job.position}</div>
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
                          {job.appliedDate}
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
                    (j) => j.status === stage,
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
                          onClick={() => setSelectedJobId(job.id)}
                        >
                          <div className="board-card-company">
                            <span>{job.company}</span>
                          </div>
                          <div className="board-card-title">{job.position}</div>
                          <div className="board-card-meta">
                            <span>{job.salaryRange || "—"}</span>
                            <span>{job.appliedDate}</span>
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
                  Highlight text on any job posting before clicking the floating
                  pill or right-click menu to save key requirements here.
                </div>
              </div>
            ) : (
              snippetJobs.map((job) => (
                <article
                  key={job.id}
                  className={`snippet-card ${job.id === selectedJobId ? "is-selected" : ""}`}
                  onClick={() => setSelectedJobId(job.id)}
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

        {/* VIEW 3: Settings & Theme */}
        {activeNav === "settings" && (
          <div className="options-settings-wrap">
            <section className="settings-card">
              <div className="settings-card-title">
                Appearance & Color Theme
              </div>
              <div className="settings-card-desc">
                Choose between Crisp Editorial Daylight, Dark Slate, or
                automatic OS theme sync.
              </div>
              <div className="jt-segmented" style={{ maxWidth: "320px" }}>
                {(["light", "dark", "system"] as ThemeMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-selected={theme === mode}
                    className={`jt-segmented-btn ${theme === mode ? "is-active" : ""}`}
                    onClick={() => handleThemeChange(mode)}
                  >
                    {mode.charAt(0).toUpperCase() + mode.slice(1)}
                  </button>
                ))}
              </div>
            </section>

            <section className="settings-card">
              <div className="settings-card-title">
                Local Data Backup (JSON)
              </div>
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
              <div className="shortcut-grid">
                <span>Focus application search bar</span>
                <span>
                  <kbd className="jt-kbd">⌘K</kbd> or{" "}
                  <kbd className="jt-kbd">/</kbd>
                </span>
                <span>Step through application rows</span>
                <span>
                  <kbd className="jt-kbd">↑</kbd> /{" "}
                  <kbd className="jt-kbd">↓</kbd>
                </span>
                <span>Close split-pane reader or active modal</span>
                <kbd className="jt-kbd">Esc</kbd>
                <span>Save new job from toolbar popup</span>
                <kbd className="jt-kbd">Enter</kbd>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* ====================================================================
          3. Right Split-Pane Details & Notes Reader
          ==================================================================== */}
      {selectedJob && (
        <aside
          className="options-reader"
          aria-label="Application Details and Notes"
        >
          <div className="reader-header">
            <div style={{ minWidth: 0 }}>
              <div className="reader-company-eyebrow">
                {selectedJob.company}
              </div>
              <h2 className="reader-role-title">{selectedJob.position}</h2>
              <div className="reader-links-row">
                <a
                  href={selectedJob.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open original posting ↗
                </a>
                {selectedJob.salaryRange && (
                  <span
                    className="jt-mono"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {selectedJob.salaryRange}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              className="jt-btn jt-btn--ghost jt-btn--icon"
              title="Close reader (Esc)"
              aria-label="Close details reader"
              onClick={() => setSelectedJobId(null)}
            >
              ✕
            </button>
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
                handleStageChange(selectedJob.id, e.target.value as JobStatus)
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
              style={{ display: "flex", flexDirection: "column", gap: "3px" }}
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

          {/* Activity Timeline */}
          <div className="jt-field">
            <span className="jt-label">Activity Timeline</span>
            <div className="jt-timeline">
              {(
                selectedJob.timeline || [
                  {
                    id: `tl-curr-${selectedJob.id}`,
                    label: `Current stage: ${STATUS_CONFIG[selectedJob.status].label}`,
                    date: selectedJob.updatedDate || selectedJob.appliedDate,
                  },
                  {
                    id: `tl-saved-${selectedJob.id}`,
                    label: "Saved to Job Tracker",
                    date: selectedJob.appliedDate,
                  },
                ]
              ).map((ev) => (
                <div key={ev.id} className="jt-timeline-item">
                  <div
                    style={{ fontWeight: 600, color: "var(--text-primary)" }}
                  >
                    {ev.label}
                  </div>
                  <div
                    className="jt-mono"
                    style={{ fontSize: "11px", color: "var(--text-muted)" }}
                  >
                    {ev.date}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Footer Actions + Inline Destructive Confirmation */}
          <div className="reader-footer-actions">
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
        </aside>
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
  </React.StrictMode>,
);
