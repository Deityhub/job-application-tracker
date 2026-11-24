/**
 * Core type definitions for the Job Application Tracker
 */

export type JobStatus =
  | 'wishlist'
  | 'applied'
  | 'screening'
  | 'interviewing'
  | 'offer'
  | 'rejected'
  | 'withdrawn'
  | 'ghosted';

export type JobSource =
  | 'linkedin'
  | 'indeed'
  | 'glassdoor'
  | 'wellfound'
  | 'lever'
  | 'greenhouse'
  | 'workday'
  | 'company-site'
  | 'referral'
  | 'other'
  | 'manual';

export interface JobApplication {
  id: string;
  company: string;
  position: string;
  location?: string;
  url?: string;
  source: JobSource;
  status: JobStatus;
  appliedDate?: string; // ISO date string
  updatedDate: string; // ISO date string
  notes?: string;
  salaryRange?: string;
  contactPerson?: string;
  contactEmail?: string;
  followUpDate?: string; // ISO date string for reminders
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
  tags?: string[];
}

export interface JobFilter {
  status?: JobStatus | 'all';
  source?: JobSource | 'all';
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  tags?: string[];
  sortBy?: 'appliedDate' | 'updatedDate' | 'company' | 'position' | 'status';
  sortOrder?: 'asc' | 'desc';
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
  jobId: string;
  type: 'followup' | 'interview' | 'custom';
  date: string; // ISO date string
  message: string;
  dismissed: boolean;
}

export interface Settings {
  autoDetectEnabled: boolean;
  reminderDefaultDays: number;
  theme: 'light' | 'dark' | 'system';
  compactView: boolean;
  showNotifications: boolean;
  currency: string;
}

// Status configuration for UI
export const STATUS_CONFIG: Record<JobStatus, { label: string; color: string; order: number }> = {
  wishlist: { label: 'Wishlist', color: 'gray', order: 0 },
  applied: { label: 'Applied', color: 'blue', order: 1 },
  screening: { label: 'Screening', color: 'indigo', order: 2 },
  interviewing: { label: 'Interviewing', color: 'purple', order: 3 },
  offer: { label: 'Offer', color: 'green', order: 4 },
  rejected: { label: 'Rejected', color: 'red', order: 5 },
  withdrawn: { label: 'Withdrawn', color: 'orange', order: 6 },
  ghosted: { label: 'Ghosted', color: 'slate', order: 7 },
};

export const SOURCE_CONFIG: Record<JobSource, { label: string; icon: string }> = {
  linkedin: { label: 'LinkedIn', icon: 'in' },
  indeed: { label: 'Indeed', icon: 'i' },
  glassdoor: { label: 'Glassdoor', icon: 'g' },
  wellfound: { label: 'Wellfound', icon: 'w' },
  lever: { label: 'Lever', icon: 'l' },
  greenhouse: { label: 'Greenhouse', icon: 'gh' },
  workday: { label: 'Workday', icon: 'wd' },
  'company-site': { label: 'Company Site', icon: '🏢' },
  referral: { label: 'Referral', icon: '🤝' },
  other: { label: 'Other', icon: '🔗' },
  manual: { label: 'Manual Entry', icon: '✏️' },
};

export const STATUS_ORDER: JobStatus[] = [
  'wishlist',
  'applied',
  'screening',
  'interviewing',
  'offer',
  'rejected',
  'withdrawn',
  'ghosted',
];

export const STATUSES_WITH_PROGRESS: JobStatus[] = [
  'wishlist',
  'applied',
  'screening',
  'interviewing',
  'offer',
];