/**
 * Utility functions for the Job Application Tracker
 */

import { v4 as uuidv4 } from 'uuid';
import { format, parseISO, isValid, differenceInDays, addDays } from 'date-fns';
import type {
  JobApplication,
  JobApplicationInput,
  JobStatus,
  JobSource,
  Reminder,
  JobFilter,
  Settings,
  ExportData,
} from '@shared/types';

// Re-export types for consumers
export type {
  JobApplication,
  JobApplicationInput,
  JobStatus,
  JobSource,
  Reminder,
  JobFilter,
  Settings,
  ExportData,
};

// Generate unique ID
export function generateId(): string {
  return uuidv4();
}

// Date formatting
export function formatDate(dateString?: string, pattern = 'MMM d, yyyy'): string {
  if (!dateString) return '—';
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return 'Invalid date';
    return format(date, pattern);
  } catch {
    return 'Invalid date';
  }
}

export function formatRelativeDate(dateString?: string): string {
  if (!dateString) return '—';
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return 'Invalid date';
    const now = new Date();
    const diff = differenceInDays(now, date);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return `${diff} days ago`;
    if (diff < 30) return `${Math.floor(diff / 7)} weeks ago`;
    return format(date, 'MMM d, yyyy');
  } catch {
    return 'Invalid date';
  }
}

export function getDaysUntil(dateString?: string): number | null {
  if (!dateString) return null;
  try {
    const date = parseISO(dateString);
    if (!isValid(date)) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return differenceInDays(date, now);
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

// Create new job application from input
export function createJobApplication(input: JobApplicationInput): JobApplication {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    company: input.company.trim(),
    position: input.position.trim(),
    location: input.location?.trim() || undefined,
    url: input.url?.trim() || undefined,
    source: input.source || 'manual',
    status: input.status || 'wishlist',
    appliedDate: input.appliedDate || (input.status && input.status !== 'wishlist' ? now : undefined),
    updatedDate: now,
    notes: input.notes?.trim() || undefined,
    salaryRange: input.salaryRange?.trim() || undefined,
    contactPerson: input.contactPerson?.trim() || undefined,
    contactEmail: input.contactEmail?.trim() || undefined,
    followUpDate: input.followUpDate || (input.status && input.status !== 'wishlist' ? addDays(now, 7).toISOString() : undefined),
    tags: input.tags?.map(t => t.trim().toLowerCase()).filter(Boolean) || [],
    metadata: {},
  };
}

// Validate job application
export function validateJobApplication(input: Partial<JobApplicationInput>): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!input.company?.trim()) {
    errors.push('Company name is required');
  }
  if (!input.position?.trim()) {
    errors.push('Position title is required');
  }
  if (input.url && !isValidUrl(input.url)) {
    errors.push('Invalid URL format');
  }
  if (input.contactEmail && !isValidEmail(input.contactEmail)) {
    errors.push('Invalid email format');
  }
  if (input.appliedDate && !isValid(parseISO(input.appliedDate))) {
    errors.push('Invalid applied date');
  }
  if (input.followUpDate && !isValid(parseISO(input.followUpDate))) {
    errors.push('Invalid follow-up date');
  }

  return { valid: errors.length === 0, errors };
}

// URL validation
export function isValidUrl(url: string): boolean {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

// Email validation
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Detect job source from URL
export function detectSourceFromUrl(url: string): JobSource {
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

// Extract domain from URL
export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return url;
  }
}

// Create reminder for job
export function createFollowUpReminder(jobId: string, followUpDate: string, defaultDays = 7): Reminder {
  const date = followUpDate || addDays(new Date().toISOString(), defaultDays).toISOString();
  return {
    id: generateId(),
    jobId,
    type: 'followup',
    date,
    message: 'Follow up on application',
    dismissed: false,
  };
}

// CSV export utilities
export function applicationsToCsv(applications: JobApplication[]): string {
  const headers = [
    'ID',
    'Company',
    'Position',
    'Location',
    'URL',
    'Source',
    'Status',
    'Applied Date',
    'Updated Date',
    'Notes',
    'Salary Range',
    'Contact Person',
    'Contact Email',
    'Follow Up Date',
    'Tags',
  ];

  const rows = applications.map(app => [
    app.id,
    escapeCsv(app.company),
    escapeCsv(app.position),
    escapeCsv(app.location || ''),
    escapeCsv(app.url || ''),
    app.source,
    app.status,
    app.appliedDate ? formatDate(app.appliedDate, 'yyyy-MM-dd') : '',
    formatDate(app.updatedDate, 'yyyy-MM-dd'),
    escapeCsv(app.notes || ''),
    escapeCsv(app.salaryRange || ''),
    escapeCsv(app.contactPerson || ''),
    escapeCsv(app.contactEmail || ''),
    app.followUpDate ? formatDate(app.followUpDate, 'yyyy-MM-dd') : '',
    escapeCsv(app.tags?.join('; ') || ''),
  ]);

  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Parse CSV to applications
export function parseCsvToApplications(csv: string): JobApplicationInput[] {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const results: JobApplicationInput[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseCsvLine(lines[i]);
    if (values.length !== headers.length) continue;

    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = values[idx]?.replace(/^"|"$/g, '').replace(/""/g, '"') || '';
    });

    const app: JobApplicationInput = {
      company: row.company,
      position: row.position,
      location: row.location || undefined,
      url: row.url || undefined,
      source: (row.source as JobSource) || 'manual',
      status: (row.status as JobStatus) || 'wishlist',
      appliedDate: row['applied date'] || undefined,
      notes: row.notes || undefined,
      salaryRange: row['salary range'] || undefined,
      contactPerson: row['contact person'] || undefined,
      contactEmail: row['contact email'] || undefined,
      followUpDate: row['follow up date'] || undefined,
      tags: row.tags ? row.tags.split(';').map(t => t.trim()).filter(Boolean) : [],
    };

    if (app.company && app.position) {
      results.push(app);
    }
  }

  return results;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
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
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current);
  return result;
}

// JSON export/import
export function applicationsToJson(applications: JobApplication[]): string {
  return JSON.stringify(applications, null, 2);
}

export function parseJsonToApplications(json: string): JobApplication[] {
  try {
    const data = JSON.parse(json);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

// Debounce utility
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

// Throttle utility
export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  limit: number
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

// Deep clone
export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

// Group by key
export function groupBy<T>(array: T[], key: keyof T): Record<string, T[]> {
  return array.reduce((groups, item) => {
    const groupKey = String(item[key]);
    if (!groups[groupKey]) groups[groupKey] = [];
    groups[groupKey].push(item);
    return groups;
  }, {} as Record<string, T[]>);
}

// Sort by multiple keys
export function multiSort<T>(array: T[], sorters: Array<{ key: keyof T; order: 'asc' | 'desc' }>): T[] {
  return [...array].sort((a, b) => {
    for (const { key, order } of sorters) {
      const aVal = a[key];
      const bVal = b[key];
      if (aVal < bVal) return order === 'asc' ? -1 : 1;
      if (aVal > bVal) return order === 'asc' ? 1 : -1;
    }
    return 0;
  });
}