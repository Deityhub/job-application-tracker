/**
 * Core type definitions for the Job Application Tracker
 */

export type JobStatus =
  | "wishlist"
  | "applied"
  | "screening"
  | "interviewing"
  | "offer"
  | "rejected"
  | "withdrawn"
  | "ghosted";

export type JobSource =
  | "linkedin"
  | "indeed"
  | "glassdoor"
  | "wellfound"
  | "lever"
  | "greenhouse"
  | "workday"
  | "company-site"
  | "referral"
  | "other"
  | "manual";

export type DocumentType = "resume" | "cover-letter" | "portfolio" | "other";

export interface JobDocument {
  id: string;
  type: DocumentType;
  label: string;
  url?: string;
  fileName?: string;
  content?: string;
  addedAt: string; // ISO date string
}

export interface InterviewEvent {
  id: string;
  title: string;
  date: string; // ISO date or datetime string (YYYY-MM-DDTHH:mm)
  durationMinutes?: number;
  locationOrLink?: string;
  interviewer?: string;
  notes?: string;
}

export interface TimelineEvent {
  id: string;
  label: string;
  date: string; // ISO date or datetime string (YYYY-MM-DDTHH:mm)
}

export interface ChecklistItem {
  id: string;
  jobId: string; // The job this checklist item belongs to
  text: string;
  done: boolean;
}

export interface JobApplication {
  id: string;
  company: string;
  position: string;
  location?: string;
  url?: string;
  source?: JobSource; // optional: manual entries may not have a detected source yet
  status: JobStatus;
  appliedDate?: string; // ISO date string
  updatedDate: string; // ISO date string
  notes?: string;
  salaryRange?: string;
  salary?: string; // backward compat: short form salary
  currency?: string; // per-job currency override (e.g. "EUR", "GBP")
  contactPerson?: string;
  contactEmail?: string;
  followUpDate?: string; // ISO datetime string (YYYY-MM-DDTHH:mm) for follow-up reminders
  interviewDate?: string; // ISO datetime string (YYYY-MM-DDTHH:mm) for primary/next interview
  interviews?: InterviewEvent[];
  timeline?: TimelineEvent[]; // activity log entries (label/date style)
  documents?: JobDocument[];
  snippet?: string; // backward compat: highlighted job spec snippet
  checklist?: ChecklistItem[];
  tags?: string[];
  metadata?: Record<string, unknown>; // For auto-detected data
}

export interface JobApplicationInput {
  company: string;
  position: string;
  location?: string;
  url?: string;
  source?: JobSource;
  status?: JobStatus;
  appliedDate?: string;
  notes?: string;
  salaryRange?: string;
  contactPerson?: string;
  contactEmail?: string;
  followUpDate?: string;
  interviewDate?: string;
  interviews?: InterviewEvent[];
  documents?: JobDocument[];
  tags?: string[];
}

export interface JobFilter {
  status?: JobStatus | "all";
  source?: JobSource | "all";
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  tags?: string[];
  sortBy?: "appliedDate" | "updatedDate" | "company" | "position" | "status";
  sortOrder?: "asc" | "desc";
}

export interface JobStats {
  total: number;
  byStatus: Record<JobStatus, number>;
  bySource: Record<JobSource, number>;
  thisWeek: number;
  thisMonth: number;
  responseRate: number;
  interviewRate: number;
  offerRate: number;
}

export interface ExportData {
  version: string;
  exportedAt: string;
  applications: JobApplication[];
}

export interface ImportResult {
  success: number;
  failed: number;
  errors: Array<{ row: number; error: string }>;
}

export interface Reminder {
  id: string;
  jobId?: string; // optional: reminders may not be tied to a specific job
  type: "followup" | "interview" | "custom";
  date: string; // ISO datetime string (YYYY-MM-DDTHH:mm)
  message: string;
  dismissed: boolean;
  snoozedUntil?: string; // ISO datetime when a snoozed reminder should re-fire
  /** Set on auto-managed reminders created for a job's scheduled interview. */
  interviewId?: string;
  /** Which of the two auto-managed interview reminders this is. */
  interviewAlert?: "advance" | "start";
}

export interface Settings {
  autoDetectEnabled: boolean;
  reminderDefaultDays: number;
  theme: "light" | "dark" | "system";
  compactView: boolean;
  showNotifications: boolean;
  /** Minutes before a scheduled interview to fire an advance reminder. 0 disables it. */
  interviewReminderLeadMinutes: number;
}

// Status configuration for UI
export const STATUS_CONFIG: Record<
  JobStatus,
  { label: string; color: string; order: number }
> = {
  wishlist: { label: "Wishlist", color: "gray", order: 0 },
  applied: { label: "Applied", color: "blue", order: 1 },
  screening: { label: "Screening", color: "indigo", order: 2 },
  interviewing: { label: "Interviewing", color: "purple", order: 3 },
  offer: { label: "Offer", color: "green", order: 4 },
  rejected: { label: "Rejected", color: "red", order: 5 },
  withdrawn: { label: "Withdrawn", color: "orange", order: 6 },
  ghosted: { label: "Ghosted", color: "slate", order: 7 },
};

export const SOURCE_CONFIG: Record<JobSource, { label: string; icon: string }> =
  {
    linkedin: { label: "LinkedIn", icon: "in" },
    indeed: { label: "Indeed", icon: "i" },
    glassdoor: { label: "Glassdoor", icon: "g" },
    wellfound: { label: "Wellfound", icon: "w" },
    lever: { label: "Lever", icon: "l" },
    greenhouse: { label: "Greenhouse", icon: "gh" },
    workday: { label: "Workday", icon: "wd" },
    "company-site": { label: "Company Site", icon: "🏢" },
    referral: { label: "Referral", icon: "🤝" },
    other: { label: "Other", icon: "🔗" },
    manual: { label: "Manual Entry", icon: "✏️" },
  };

export const DOCUMENT_TYPE_CONFIG: Record<
  DocumentType,
  { label: string; icon: string }
> = {
  resume: { label: "Resume", icon: "📄" },
  "cover-letter": { label: "Cover Letter", icon: "✉️" },
  portfolio: { label: "Portfolio", icon: "🗂️" },
  other: { label: "Document", icon: "📎" },
};

export const STATUS_ORDER: JobStatus[] = [
  "wishlist",
  "applied",
  "screening",
  "interviewing",
  "offer",
  "rejected",
  "withdrawn",
  "ghosted",
];

export const STATUSES_WITH_PROGRESS: JobStatus[] = [
  "wishlist",
  "applied",
  "screening",
  "interviewing",
  "offer",
];
