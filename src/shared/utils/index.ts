/**
 * Utility functions for the Job Application Tracker
 */

import { v4 as uuidv4 } from "uuid";
import {
  format,
  parseISO,
  isValid,
  differenceInDays,
  addDays,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameDay,
} from "date-fns";
import type {
  JobApplication,
  JobApplicationInput,
  JobStatus,
  JobSource,
  JobDocument,
  DocumentType,
  InterviewEvent,
  Reminder,
  JobFilter,
  Settings,
  ExportData,
} from "@shared/types";

export type {
  JobApplication,
  JobApplicationInput,
  JobStatus,
  JobSource,
  JobDocument,
  DocumentType,
  InterviewEvent,
  Reminder,
  JobFilter,
  Settings,
  ExportData,
};

export function generateId(): string {
  return uuidv4();
}

export function formatDate(
  dateString?: string,
  pattern = "MMM d, yyyy",
): string {
  if (!dateString) return "—";
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return "Invalid date";
    return format(date, pattern);
  } catch {
    return "Invalid date";
  }
}

export function formatDateTime(dateString?: string): string {
  if (!dateString) return "—";
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return "Invalid date";
    if (dateString.includes("T") && dateString.split("T")[1]?.length >= 5) {
      return format(date, "MMM d, yyyy · h:mm a");
    }
    return format(date, "MMM d, yyyy");
  } catch {
    return "Invalid date";
  }
}

/**
 * Re-exported from @shared/currency for backward compatibility.
 * Strips currency codes and symbols from free-text salary input.
 */
export { sanitizeSalaryRange } from "@shared/currency";

export function formatRelativeDate(dateString?: string): string {
  if (!dateString) return "—";
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return "Invalid date";
    const now = new Date();
    const diff = differenceInDays(now, date);
    if (diff === 0) return "Today";
    if (diff === 1) return "Yesterday";
    if (diff < 7) return `${diff} days ago`;
    if (diff < 30) return `${Math.floor(diff / 7)} weeks ago`;
    return format(date, "MMM d, yyyy");
  } catch {
    return "Invalid date";
  }
}

export function getDaysUntil(dateString?: string): number | null {
  if (!dateString) return null;
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return null;
    const target = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
    );
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return differenceInDays(target, now);
  } catch {
    return null;
  }
}

export function isOverdue(dateString?: string): boolean {
  const days = getDaysUntil(dateString);
  return days !== null && days < 0;
}

export function isDueSoon(dateString?: string, days = 3): boolean {
  const daysUntil = getDaysUntil(dateString);
  return daysUntil !== null && daysUntil >= 0 && daysUntil <= days;
}

export function createJobDocument(input: {
  type: DocumentType;
  label: string;
  url?: string;
  fileName?: string;
  content?: string;
}): JobDocument {
  return {
    id: generateId(),
    type: input.type,
    label: input.label.trim(),
    url: input.url?.trim() || undefined,
    fileName: input.fileName?.trim() || undefined,
    content: input.content || undefined,
    addedAt: new Date().toISOString(),
  };
}

export function createInterviewEvent(input: {
  title: string;
  date: string;
  durationMinutes?: number;
  locationOrLink?: string;
  interviewer?: string;
  notes?: string;
}): InterviewEvent {
  return {
    id: generateId(),
    title: input.title.trim() || "Interview",
    date: input.date,
    durationMinutes: input.durationMinutes || 45,
    locationOrLink: input.locationOrLink?.trim() || undefined,
    interviewer: input.interviewer?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
  };
}

export function getJobInterviews(job: JobApplication): InterviewEvent[] {
  const list: InterviewEvent[] = [...(job.interviews ?? [])];
  if (job.interviewDate && list.length === 0) {
    list.push({
      id: `legacy-${job.id}`,
      title: "Scheduled Interview",
      date: job.interviewDate,
    });
  }
  return list.sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  );
}

/** Free-text job search used by the popup's Recent tab (mirrors the
 *  dashboard search fields: company, role, location, notes, snippet, tags). */
export function searchJobs(
  jobs: JobApplication[],
  query: string,
  limit = 30,
): JobApplication[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return jobs
    .filter((job) => {
      if (job.company.toLowerCase().includes(q)) return true;
      if (job.position.toLowerCase().includes(q)) return true;
      if ((job.location || "").toLowerCase().includes(q)) return true;
      if ((job.notes || "").toLowerCase().includes(q)) return true;
      if ((job.snippet || "").toLowerCase().includes(q)) return true;
      return (job.tags || []).some((tag) => tag.toLowerCase().includes(q));
    })
    .slice(0, limit);
}

export function getNextInterview(job: JobApplication): InterviewEvent | null {
  const all = getJobInterviews(job);
  if (all.length === 0) return null;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const upcoming = all.find(
    (ev) => new Date(ev.date).getTime() >= startOfToday.getTime(),
  );
  return upcoming ?? all[all.length - 1];
}

export function createJobApplication(
  input: JobApplicationInput,
): JobApplication {
  const now = new Date().toISOString();
  const interviews = input.interviews ?? [];
  const nextInterviewDate =
    input.interviewDate ||
    (interviews.length > 0
      ? [...interviews].sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
        )[0].date
      : undefined);

  return {
    id: generateId(),
    company: input.company.trim(),
    position: input.position.trim(),
    location: input.location?.trim() || undefined,
    url: input.url?.trim() || undefined,
    source: input.source || "manual",
    status: input.status || "wishlist",
    appliedDate:
      input.appliedDate ||
      (input.status && input.status !== "wishlist" ? now : undefined),
    updatedDate: now,
    notes: input.notes?.trim() || undefined,
    salaryRange: input.salaryRange?.trim() || undefined,
    contactPerson: input.contactPerson?.trim() || undefined,
    contactEmail: input.contactEmail?.trim() || undefined,
    followUpDate:
      input.followUpDate ||
      (input.status && input.status !== "wishlist"
        ? addDays(now, 7).toISOString()
        : undefined),
    interviewDate: nextInterviewDate,
    interviews,
    documents: input.documents ?? [],
    tags: input.tags?.map((t) => t.trim().toLowerCase()).filter(Boolean) || [],
    metadata: {},
  };
}

export function validateJobApplication(input: Partial<JobApplicationInput>): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!input.company?.trim()) {
    errors.push("Company name is required");
  }
  if (!input.position?.trim()) {
    errors.push("Position title is required");
  }
  if (input.url && !isValidUrl(input.url)) {
    errors.push("Invalid URL format");
  }
  if (input.contactEmail && !isValidEmail(input.contactEmail)) {
    errors.push("Invalid email format");
  }
  if (input.appliedDate && !isValid(parseISO(input.appliedDate))) {
    errors.push("Invalid applied date");
  }
  if (input.followUpDate && !isValid(parseISO(input.followUpDate))) {
    errors.push("Invalid follow-up date");
  }
  if (input.interviewDate && !isValid(parseISO(input.interviewDate))) {
    errors.push("Invalid interview date");
  }

  return { valid: errors.length === 0, errors };
}

export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function detectSourceFromUrl(url: string): JobSource {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) return "other";
    const hostname = parsed.hostname.replace("www.", "");
    if (hostname.includes("linkedin.com")) return "linkedin";
    if (hostname.includes("indeed.com")) return "indeed";
    if (hostname.includes("glassdoor.com")) return "glassdoor";
    if (hostname.includes("wellfound.com")) return "wellfound";
    if (hostname.includes("lever.co")) return "lever";
    if (hostname.includes("greenhouse.io")) return "greenhouse";
    if (
      hostname.includes("workday.com") ||
      hostname.includes("myworkdayjobs.com")
    )
      return "workday";
    return "company-site";
  } catch {
    return "other";
  }
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return url;
  }
}

export function createFollowUpReminder(
  jobId: string,
  followUpDate: string,
  defaultDays = 7,
): Reminder {
  const date =
    followUpDate ||
    addDays(new Date().toISOString(), defaultDays).toISOString();
  return {
    id: generateId(),
    jobId,
    type: "followup",
    date,
    message: "Follow up on application",
    dismissed: false,
  };
}

export function applicationsToCsv(applications: JobApplication[]): string {
  const headers = [
    "ID",
    "Company",
    "Position",
    "Location",
    "URL",
    "Source",
    "Status",
    "Applied Date",
    "Updated Date",
    "Notes",
    "Salary Range",
    "Contact Person",
    "Contact Email",
    "Follow Up Date",
    "Interview Date",
    "Documents",
    "Tags",
  ];

  const rows = applications.map((app) => {
    const nextInterview = getNextInterview(app);
    const docsSummary = (app.documents ?? [])
      .map((d) => `${d.type}:${d.label}${d.url ? ` (${d.url})` : ""}`)
      .join("; ");

    return [
      app.id,
      escapeCsv(app.company),
      escapeCsv(app.position),
      escapeCsv(app.location || ""),
      escapeCsv(app.url || ""),
      app.source,
      app.status,
      app.appliedDate ? formatDate(app.appliedDate, "yyyy-MM-dd") : "",
      formatDate(app.updatedDate, "yyyy-MM-dd"),
      escapeCsv(app.notes || ""),
      escapeCsv(app.salaryRange || ""),
      escapeCsv(app.contactPerson || ""),
      escapeCsv(app.contactEmail || ""),
      app.followUpDate ? formatDate(app.followUpDate, "yyyy-MM-dd") : "",
      nextInterview ? nextInterview.date : "",
      escapeCsv(docsSummary),
      escapeCsv(app.tags?.join("; ") || ""),
    ];
  });

  return [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
}

function escapeCsv(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function parseCsvToApplications(csv: string): JobApplicationInput[] {
  const lines = csv.trim().split("\n");
  if (lines.length < 2) return [];

  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const results: JobApplicationInput[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length !== headers.length) continue;

    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx]?.replace(/^"|"$/g, "").replace(/""/g, '"') || "";
    });

    const documents: JobDocument[] = [];
    if (row.documents) {
      row.documents.split(";").forEach((entry) => {
        const trimmed = entry.trim();
        if (!trimmed) return;
        const colonIdx = trimmed.indexOf(":");
        const rawType =
          colonIdx > 0 ? trimmed.slice(0, colonIdx).trim() : "other";
        const rest =
          colonIdx > 0 ? trimmed.slice(colonIdx + 1).trim() : trimmed;
        const urlMatch = rest.match(/^(.*?)\s*\((https?:\/\/[^)]+)\)$/);
        const docType: DocumentType =
          rawType === "resume" ||
          rawType === "cover-letter" ||
          rawType === "portfolio"
            ? rawType
            : "other";
        documents.push(
          createJobDocument({
            type: docType,
            label: urlMatch ? urlMatch[1].trim() : rest,
            url: urlMatch ? urlMatch[2].trim() : undefined,
          }),
        );
      });
    }

    const interviewDate = row["interview date"] || undefined;
    const interviews: InterviewEvent[] = interviewDate
      ? [
          createInterviewEvent({
            title: "Scheduled Interview",
            date: interviewDate,
          }),
        ]
      : [];

    const app: JobApplicationInput = {
      company: row.company,
      position: row.position,
      location: row.location || undefined,
      url: row.url || undefined,
      source: (row.source as JobSource) || "manual",
      status: (row.status as JobStatus) || "wishlist",
      appliedDate: row["applied date"] || undefined,
      notes: row.notes || undefined,
      salaryRange: row["salary range"] || undefined,
      contactPerson: row["contact person"] || undefined,
      contactEmail: row["contact email"] || undefined,
      followUpDate: row["follow up date"] || undefined,
      interviewDate,
      interviews,
      documents,
      tags: row.tags
        ? row.tags
            .split(";")
            .map((t) => t.trim())
            .filter(Boolean)
        : [],
    };

    if (app.company && app.position) {
      results.push(app);
    }
  }

  return results;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

export function applicationsToJson(applications: JobApplication[]): string {
  return JSON.stringify(applications, null, 2);
}

export function parseJsonToApplications(json: string): JobApplication[] {
  try {
    const data = JSON.parse(json);
    if (Array.isArray(data)) return data;
    if (data && Array.isArray(data.applications)) return data.applications;
    return [];
  } catch {
    return [];
  }
}

export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number,
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  limit: number,
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      fn(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export function groupBy<T>(array: T[], key: keyof T): Record<string, T[]> {
  return array.reduce(
    (groups, item) => {
      const groupKey = String(item[key]);
      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(item);
      return groups;
    },
    {} as Record<string, T[]>,
  );
}

export function multiSort<T>(
  array: T[],
  sorters: Array<{ key: keyof T; order: "asc" | "desc" }>,
): T[] {
  return [...array].sort((a, b) => {
    for (const { key, order } of sorters) {
      const aVal = a[key];
      const bVal = b[key];
      if (aVal < bVal) return order === "asc" ? -1 : 1;
      if (aVal > bVal) return order === "asc" ? 1 : -1;
    }
    return 0;
  });
}

/* ==========================================================================
   Date Picker Utilities
   ========================================================================== */

/** Get all dates in a given month as Date objects. */
export function getMonthDays(year: number, month: number): Date[] {
  const start = startOfMonth(new Date(year, month, 1));
  const end = endOfMonth(new Date(year, month, 1));
  return eachDayOfInterval({ start, end });
}

/** Short weekday names starting with Sunday. */
export function getMonthWeekdays(): string[] {
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
}

/** Check if a date is disabled relative to min/max bounds. */
export function isDateDisabled(
  date: Date,
  minDate?: Date,
  maxDate?: Date,
): boolean {
  if (minDate && date < startOfMonth(minDate)) return true;
  if (maxDate && date > endOfMonth(maxDate)) return true;
  return false;
}

/** Check if two dates are the same calendar day. */
export function isDateSelected(date: Date, selected: Date | undefined): boolean {
  return selected !== undefined && isSameDay(date, selected);
}

/** Check if a date is today. */
export function isDateToday(date: Date): boolean {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime() === today.getTime();
}

/** Parse an ISO date string into a Date, or undefined if invalid. */
export function parseISODate(value?: string): Date | undefined {
  if (!value) return undefined;
  const d = parseISO(value);
  return isValid(d) ? d : undefined;
}

/** Format a Date as YYYY-MM-DD for storage. */
export function formatPickerDate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

/** Format a Date as YYYY-MM-DDTHH:mm for storage. */
export function formatPickerDateTime(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

/** Format a Date for human-readable display in the input field. */
export function formatDateDisplay(
  date: Date | string,
  pattern = "MMM d, yyyy",
): string {
  const d = typeof date === "string" ? parseISO(date) : date;
  if (!d || !isValid(d)) return "";
  return format(d, pattern);
}
