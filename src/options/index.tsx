/**
 * Options Page - Full Dashboard for Job Application Tracker
 * Kanban board, list view, filters, export/import, settings
 * Built with WCAG 2.1 AA accessibility standards
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import {
  jobStorage,
  settingsStorage,
  type JobApplication,
  type JobStatus,
  type JobFilter,
  type Settings,
  type JobSource,
} from '@shared/storage';
import {
  formatDate,
  generateId,
  validateJobApplication,
  applicationsToCsv,
  parseCsvToApplications,
  parseJsonToApplications,
  getDaysUntil,
  type JobApplicationInput,
} from '@shared/utils';
import { STATUS_CONFIG, STATUS_ORDER, SOURCE_CONFIG } from '@shared/types';
import './styles.css';

// ============================================
// Components
// ============================================

// ── Status Badge ──
const StatusBadge: React.FC<{ status: JobStatus }> = ({ status }) => {
  const badgeVariant = `badge--${status}`;
  return (
    <span
      className={`badge badge--filled ${badgeVariant}`}
      aria-label={`Status: ${STATUS_CONFIG[status as JobStatus].label}`}
    >
      {STATUS_CONFIG[status as JobStatus].label}
    </span>
  );
};

// ── Source Badge ──
const SourceBadge: React.FC<{ source: JobSource }> = ({ source }) => {
  const config = SOURCE_CONFIG[source];
  return (
    <span className="source-badge" aria-label={`Source: ${config.label}`}>
      {config.label}
    </span>
  );
};

// ── Job Card ──
const JobCard: React.FC<{
  job: JobApplication;
  onClick: (job: JobApplication) => void;
  onStatusChange: (id: string, status: JobStatus) => void;
  onDelete: (id: string) => void;
  onOpenUrl: (url: string) => void;
}> = ({ job, onClick, onStatusChange, onDelete, onOpenUrl }) => {
  const daysUntil = job.followUpDate ? getDaysUntil(job.followUpDate) : null;
  const overdue = daysUntil !== null && daysUntil < 0;
  const dueSoon = daysUntil !== null && daysUntil >= 0 && daysUntil <= 3;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick(job);
    }
  };

  return (
    <div
      className="job-card card card--hoverable"
      role="button"
      tabIndex={0}
      aria-label={`Job: ${job.position} at ${job.company}, status ${STATUS_CONFIG[job.status as JobStatus].label}`}
      onClick={() => onClick(job)}
      onKeyDown={handleKeyDown}
    >
      <div className="job-card-header">
        <div className="job-info">
          <h3 className="job-title">{job.position}</h3>
          <p className="job-company">{job.company}</p>
        </div>
        <div className="job-badges">
          <StatusBadge status={job.status as JobStatus} />
          <SourceBadge source={job.source} />
        </div>
      </div>

      <div className="job-meta" aria-label="Job details">
        {job.location && (
          <span className="meta-item" aria-label={`Location: ${job.location}`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3"></circle>
            </svg>
            {job.location}
          </span>
        )}
        {job.salaryRange && (
          <span className="meta-item" aria-label={`Salary: ${job.salaryRange}`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="12" y1="1" x2="12" y2="23"></line>
              <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
            </svg>
            {job.salaryRange}
          </span>
        )}
        <span className="meta-item" aria-label={`Applied: ${formatDate(job.appliedDate || job.updatedDate, 'MMM d, yyyy')}`}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          {formatDate(job.appliedDate || job.updatedDate, 'MMM d, yyyy')}
        </span>
        {daysUntil !== null && (
          <span className={`meta-item followup ${overdue ? 'overdue' : dueSoon ? 'soon' : ''}`} aria-label={overdue ? `${Math.abs(daysUntil)} days overdue` : daysUntil === 0 ? 'Due today' : `${daysUntil} days left`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            {overdue ? `${Math.abs(daysUntil)}d overdue` : daysUntil === 0 ? 'Due today' : `${daysUntil}d left`}
          </span>
        )}
      </div>

      {job.contactPerson && (
        <div className="job-contact" aria-label="Contact information">
          <span>👤 {job.contactPerson}</span>
          {job.contactEmail && <span>✉️ {job.contactEmail}</span>}
        </div>
      )}

      {job.tags && job.tags.length > 0 && (
        <div className="job-tags" aria-label="Tags">
          {job.tags.slice(0, 4).map(tag => (
            <span key={tag} className="tag">{tag}</span>
          ))}
          {job.tags.length > 4 && <span className="tag more">+{job.tags.length - 4}</span>}
        </div>
      )}

      {job.notes && (
        <div className="job-notes-preview" aria-label="Notes preview">
          {job.notes.slice(0, 150)}{job.notes.length > 150 ? '...' : ''}
        </div>
      )}

      <div className="job-footer">
        <select
          className="status-select"
          aria-label={`Change status for ${job.position}`}
          value={job.status}
          onChange={(e) => onStatusChange(job.id, e.target.value as JobStatus)}
          onClick={(e) => e.stopPropagation()}
        >
          {STATUS_ORDER.map((s: JobStatus) => (
            <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
          ))}
        </select>
        <div className="job-actions">
          {job.url && (
            <button className="icon-btn btn btn--icon btn--ghost" onClick={(e) => { e.stopPropagation(); onOpenUrl(job.url!); }} title="Open job posting" aria-label={`Open ${job.position} job posting`}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                <polyline points="15 3 21 3 21 9"></polyline>
                <line x1="10" y1="14" x2="21" y2="3"></line>
              </svg>
            </button>
          )}
          <button className="icon-btn btn btn--icon btn--danger" onClick={(e) => { e.stopPropagation(); onDelete(job.id); }} title="Delete" aria-label={`Delete ${job.position} at ${job.company}`}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Kanban Column ──
const KanbanColumn: React.FC<{
  status: JobStatus;
  jobs: JobApplication[];
  onJobClick: (job: JobApplication) => void;
  onStatusChange: (id: string, status: JobStatus) => void;
  onDelete: (id: string) => void;
  onOpenUrl: (url: string) => void;
}> = ({ status, jobs, onJobClick, onStatusChange, onDelete, onOpenUrl }) => {
  const config = STATUS_CONFIG[status as JobStatus];

  return (
    <div className="kanban-column" aria-label={`${config.label} column (${jobs.length} jobs)`}>
      <div className="kanban-header" style={{ borderTopColor: `var(--color-${config.color === 'gray' ? 'slate' : config.color}-500)` }}>
        <div className="kanban-header-content">
          <span className="kanban-status-label">{config.label}</span>
          <span className="kanban-count">{jobs.length}</span>
        </div>
      </div>
      <div className="kanban-cards" role="list">
        {jobs.map(job => (
          <JobCard
            key={job.id}
            job={job}
            onClick={() => onJobClick(job)}
            onStatusChange={onStatusChange}
            onDelete={onDelete}
            onOpenUrl={onOpenUrl}
          />
        ))}
        {jobs.length === 0 && (
          <div className="kanban-empty" role="listitem">Drag here or click + to add</div>
        )}
      </div>
      <button className="kanban-add-btn btn btn--ghost" onClick={() => onJobClick({ id: '', company: '', position: '', status, source: 'manual' } as JobApplication)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
        Add
      </button>
    </div>
  );
};

// ── Job Modal ──
const JobModal: React.FC<{
  job: JobApplication | null;
  onClose: () => void;
  onSave: (job: JobApplication) => void;
  onDelete: (id: string) => void;
}> = ({ job, onClose, onSave, onDelete }) => {
  const [formData, setFormData] = useState<JobApplicationInput>({
    company: '',
    position: '',
    location: '',
    url: '',
    source: 'manual',
    status: 'wishlist',
    notes: '',
    salaryRange: '',
    contactPerson: '',
    contactEmail: '',
    followUpDate: '',
    tags: [],
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const isEditing = !!job;

  useEffect(() => {
    if (job) {
      setFormData({
        company: job.company,
        position: job.position,
        location: job.location || '',
        url: job.url || '',
        source: job.source,
        status: job.status,
        notes: job.notes || '',
        salaryRange: job.salaryRange || '',
        contactPerson: job.contactPerson || '',
        contactEmail: job.contactEmail || '',
        followUpDate: job.followUpDate ? job.followUpDate.split('T')[0] : '',
        tags: job.tags || [],
      });
    } else {
      setFormData({
        company: '',
        position: '',
        location: '',
        url: '',
        source: 'manual',
        status: 'wishlist',
        notes: '',
        salaryRange: '',
        contactPerson: '',
        contactEmail: '',
        followUpDate: '',
        tags: [],
      });
    }
  }, [job]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateJobApplication(formData);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSubmitting(true);
    try {
      const app: JobApplication = {
        id: job?.id || generateId(),
        ...formData,
        source: formData.source || 'manual',
        status: formData.status || 'wishlist',
        appliedDate: formData.status !== 'wishlist' && !job?.appliedDate ? new Date().toISOString() : job?.appliedDate,
        updatedDate: new Date().toISOString(),
        tags: formData.tags?.map(t => t.trim().toLowerCase()).filter(Boolean) || [],
        metadata: job?.metadata,
      };
      await onSave(app);
      onClose();
    } catch (error) {
      setErrors(['Failed to save application']);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChange = (field: keyof JobApplicationInput, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors.length) setErrors([]);
  };

  if (!job && !isEditing) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header">
          <h2 id="modal-title">{isEditing ? 'Edit Application' : 'Add Application'}</h2>
          <button
            className="btn btn--icon btn--ghost"
            onClick={onClose}
            aria-label="Close modal"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {errors.length > 0 && (
          <div className="errors" role="alert" aria-live="polite">
            {errors.map((err, i) => <div key={i} role="alertitem">{err}</div>)}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="company" className="form-field-label">Company <span aria-hidden="true">*</span></label>
              <input
                id="company"
                className="form-field-input"
                type="text"
                value={formData.company}
                onChange={(e) => handleChange('company', e.target.value)}
                placeholder="e.g., Google"
                required
                aria-required="true"
              />
            </div>
            <div className="form-field">
              <label htmlFor="position" className="form-field-label">Position <span aria-hidden="true">*</span></label>
              <input
                id="position"
                className="form-field-input"
                type="text"
                value={formData.position}
                onChange={(e) => handleChange('position', e.target.value)}
                placeholder="e.g., Software Engineer"
                required
                aria-required="true"
              />
            </div>
            <div className="form-field">
              <label htmlFor="location" className="form-field-label">Location</label>
              <input
                id="location"
                className="form-field-input"
                type="text"
                value={formData.location}
                onChange={(e) => handleChange('location', e.target.value)}
                placeholder="e.g., San Francisco, CA"
              />
            </div>
            <div className="form-field">
              <label htmlFor="url" className="form-field-label">Job URL</label>
              <input
                id="url"
                className="form-field-input"
                type="url"
                value={formData.url}
                onChange={(e) => handleChange('url', e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div className="form-field">
              <label htmlFor="status" className="form-field-label">Status</label>
              <select
                id="status"
                className="form-field-select"
                value={formData.status}
                onChange={(e) => handleChange('status', e.target.value)}
              >
                {STATUS_ORDER.map((s: JobStatus) => (
                  <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="source" className="form-field-label">Source</label>
              <select
                id="source"
                className="form-field-select"
                value={formData.source}
                onChange={(e) => handleChange('source', e.target.value)}
              >
                <option value="manual">Manual Entry</option>
                <option value="linkedin">LinkedIn</option>
                <option value="indeed">Indeed</option>
                <option value="glassdoor">Glassdoor</option>
                <option value="wellfound">Wellfound</option>
                <option value="lever">Lever</option>
                <option value="greenhouse">Greenhouse</option>
                <option value="workday">Workday</option>
                <option value="company-site">Company Site</option>
                <option value="referral">Referral</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="form-field full-width">
            <label htmlFor="notes" className="form-field-label">Notes</label>
            <textarea
              id="notes"
              className="form-field-textarea"
              value={formData.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              placeholder="Interview details, contact info, follow-up notes..."
              rows={4}
            />
          </div>

          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="salaryRange" className="form-field-label">Salary Range</label>
              <input
                id="salaryRange"
                className="form-field-input"
                type="text"
                value={formData.salaryRange}
                onChange={(e) => handleChange('salaryRange', e.target.value)}
                placeholder="e.g., $120k - $150k"
              />
            </div>
            <div className="form-field">
              <label htmlFor="contactPerson" className="form-field-label">Contact Person</label>
              <input
                id="contactPerson"
                className="form-field-input"
                type="text"
                value={formData.contactPerson}
                onChange={(e) => handleChange('contactPerson', e.target.value)}
                placeholder="Recruiter/hiring manager name"
              />
            </div>
            <div className="form-field">
              <label htmlFor="contactEmail" className="form-field-label">Contact Email</label>
              <input
                id="contactEmail"
                className="form-field-input"
                type="email"
                value={formData.contactEmail}
                onChange={(e) => handleChange('contactEmail', e.target.value)}
                placeholder="recruiter@company.com"
              />
            </div>
            <div className="form-field">
              <label htmlFor="followUpDate" className="form-field-label">Follow-up Date</label>
              <input
                id="followUpDate"
                className="form-field-input"
                type="date"
                value={formData.followUpDate || ''}
                onChange={(e) => handleChange('followUpDate', e.target.value)}
              />
            </div>
            <div className="form-field">
              <label htmlFor="tags" className="form-field-label">Tags (comma-separated)</label>
              <input
                id="tags"
                className="form-field-input"
                type="text"
                value={formData.tags?.join(', ') || ''}
                onChange={(e) => handleChange('tags', e.target.value)}
                placeholder="frontend, react, remote"
              />
            </div>
          </div>

          <div className="form-actions">
            {isEditing && (
              <button type="button" className="btn btn--danger" onClick={() => { onDelete(job!.id); onClose(); }}>
                Delete
              </button>
            )}
            <button type="button" className="btn btn--secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Add Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ── Stats Cards ──
interface StatCard {
  label: string;
  value: string | number;
  color: string;
  icon: string;
}

const StatsCards: React.FC<{ stats: Awaited<ReturnType<typeof jobStorage.getStats>> }> = ({ stats }) => {
  const cards: StatCard[] = [
    { label: 'Total Applications', value: stats.total, color: 'primary', icon: '📋' },
    { label: 'This Week', value: stats.thisWeek, color: 'blue', icon: '📅' },
    { label: 'This Month', value: stats.thisMonth, color: 'indigo', icon: '📆' },
    { label: 'Interviewing', value: stats.byStatus.interviewing || 0, color: 'purple', icon: '💬' },
    { label: 'Offers', value: stats.byStatus.offer || 0, color: 'green', icon: '🎉' },
    { label: 'Response Rate', value: `${Math.round(stats.responseRate * 100)}%`, color: 'orange', icon: '📊' },
  ];

  return (
    <div className="stats-grid" aria-label="Application statistics">
      {cards.map((card, i) => (
        <div key={i} className="stat-card" style={{ borderLeftColor: `var(--color-${card.color}-600)` }}>
          <div className="stat-icon" aria-hidden="true">{card.icon}</div>
          <div className="stat-content">
            <div className="stat-value" style={{ color: `var(--color-${card.color}-600)` }}>{card.value}</div>
            <div className="stat-label">{card.label}</div>
          </div>
        </div>
      ))}
    </div>
  );
};

// ── Empty State ──
const EmptyState: React.FC<{ onAdd: () => void }> = ({ onAdd }) => (
  <div className="empty-state">
    <svg width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
      <circle cx="12" cy="10" r="3"></circle>
    </svg>
    <h3>No applications yet</h3>
    <p>Start tracking your job applications to stay organized</p>
    <button className="btn btn--primary btn--large" onClick={onAdd}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <line x1="12" y1="5" x2="12" y2="19"></line>
        <line x1="5" y1="12" x2="19" y2="12"></line>
      </svg>
      Add First Application
    </button>
  </div>
);

// ── Export/Import Dialog ──
const ExportImportDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importFormat, setImportFormat] = useState<'csv' | 'json'>('csv');
  const [importResult, setImportResult] = useState<{ success: number; failed: number } | null>(null);
  const [exportData, setExportData] = useState<string>('');
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('json');
  const [loading, setLoading] = useState(false);

  const handleExport = async (format: 'csv' | 'json') => {
    setLoading(true);
    try {
      const data = await jobStorage.exportData();
      if (format === 'csv') {
        setExportData(applicationsToCsv(data.applications));
      } else {
        setExportData(JSON.stringify(data, null, 2));
      }
      setExportFormat(format);
    } catch (error) {
      console.error('Export failed:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([exportData], { type: exportFormat === 'csv' ? 'text/csv' : 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `job-applications-${new Date().toISOString().split('T')[0]}.${exportFormat}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (file: File) => {
    setLoading(true);
    try {
      const text = await file.text();
      let applications: JobApplicationInput[];

      if (importFormat === 'csv') {
        applications = parseCsvToApplications(text);
      } else {
        applications = parseJsonToApplications(text);
      }

      let success = 0;
      let failed = 0;
      for (const app of applications) {
        const validation = validateJobApplication(app);
        if (validation.valid) {
          await jobStorage.save({
            ...app,
            id: generateId(),
            source: app.source || 'manual',
            status: app.status || 'wishlist',
            appliedDate: app.status !== 'wishlist' ? new Date().toISOString() : undefined,
            updatedDate: new Date().toISOString(),
            tags: app.tags?.map(t => t.trim().toLowerCase()).filter(Boolean) || [],
          });
          success++;
        } else {
          failed++;
        }
      }
      setImportResult({ success, failed });
    } catch (error) {
      console.error('Import failed:', error);
      setImportResult({ success: 0, failed: 1 });
    } finally {
      setLoading(false);
      setImportFile(null);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal large" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="export-import-title">
        <div className="modal-header">
          <h2 id="export-import-title">Export / Import Data</h2>
          <button
            className="btn btn--icon btn--ghost"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div className="modal-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={activeTab === 'export'}
            className={activeTab === 'export' ? 'active' : ''}
            onClick={() => setActiveTab('export')}
          >
            Export
          </button>
          <button
            role="tab"
            aria-selected={activeTab === 'import'}
            className={activeTab === 'import' ? 'active' : ''}
            onClick={() => setActiveTab('import')}
          >
            Import
          </button>
        </div>

        {activeTab === 'export' && (
          <div className="export-panel">
            <div className="export-options">
              <label>
                <input type="radio" name="exportFormat" value="json" checked={exportFormat === 'json'} onChange={() => handleExport('json')} />
                <span>JSON (full data with metadata)</span>
              </label>
              <label>
                <input type="radio" name="exportFormat" value="csv" checked={exportFormat === 'csv'} onChange={() => handleExport('csv')} />
                <span>CSV (spreadsheet compatible)</span>
              </label>
            </div>

            {exportData && (
              <div className="export-preview">
                <textarea readOnly value={exportData} rows={10} aria-label="Exported data" />
                <div className="export-actions">
                  <button className="btn btn--primary" onClick={handleDownload} disabled={loading}>
                    {loading ? 'Preparing...' : `Download ${exportFormat.toUpperCase()}`}
                  </button>
                </div>
              </div>
            )}

            {!exportData && (
              <div className="export-empty">
                <p>Select a format to generate export</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'import' && (
          <div className="import-panel">
            <div className="import-options">
              <label>
                <input type="radio" name="importFormat" value="csv" checked={importFormat === 'csv'} onChange={() => setImportFormat('csv')} />
                <span>CSV</span>
              </label>
              <label>
                <input type="radio" name="importFormat" value="json" checked={importFormat === 'json'} onChange={() => setImportFormat('json')} />
                <span>JSON</span>
              </label>
            </div>

            <div className="file-dropzone" onClick={() => fileInputRef.current?.click()} aria-label="Select import file">
              <input
                ref={fileInputRef}
                type="file"
                accept={importFormat === 'csv' ? '.csv' : '.json'}
                onChange={(e) => e.target.files?.[0] && setImportFile(e.target.files[0])}
                style={{ display: 'none' }}
                aria-label={importFormat.toUpperCase() + ' file'}
              />
              {importFile ? (
                <div className="file-selected">
                  <span>📄 {importFile.name} ({Math.round(importFile.size / 1024)} KB)</span>
                  <button className="btn btn--secondary" onClick={(e) => { e.stopPropagation(); setImportFile(null); }} aria-label="Remove file">
                    Remove
                  </button>
                </div>
              ) : (
                <div className="dropzone-empty">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="17 8 12 3 7 8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                  </svg>
                  <p>Click to select {importFormat.toUpperCase()} file</p>
                  <span>Or drag and drop</span>
                </div>
              )}
            </div>

            {importFile && (
              <div className="import-actions">
                <button className="btn btn--primary" onClick={() => handleImport(importFile!)} disabled={loading}>
                  {loading ? 'Importing...' : `Import ${importFile.name}`}
                </button>
              </div>
            )}

            {importResult && (
              <div className="import-result" role="status" aria-live="polite">
                <div className="result-success">✅ Successfully imported: {importResult.success}</div>
                {importResult.failed > 0 && <div className="result-failed">❌ Failed: {importResult.failed}</div>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const fileInputRef = React.createRef<HTMLInputElement>();

// ── Settings Dialog ──
const SettingsDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const [settings, setSettings] = useState<Settings>({
    autoDetectEnabled: true,
    reminderDefaultDays: 7,
    theme: 'system',
    compactView: false,
    showNotifications: true,
    currency: 'USD',
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (open) {
      settingsStorage.get().then(s => {
        setSettings(s);
        setLoading(false);
      });
    }
  }, [open]);

  const handleChange = async (key: keyof Settings, value: unknown) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    await settingsStorage.set(newSettings);
  };

  if (!open || loading) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-header">
          <h2 id="settings-title">Settings</h2>
          <button
            className="btn btn--icon btn--ghost"
            onClick={onClose}
            aria-label="Close settings"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div className="settings-sections">
          <div className="settings-section">
            <h3>General</h3>
            <div className="setting-item">
              <div className="setting-info">
                <label>Auto-detect job postings</label>
                <span>Automatically extract job data from LinkedIn, Indeed, etc.</span>
              </div>
              <input
                type="checkbox"
                checked={settings.autoDetectEnabled}
                onChange={(e) => handleChange('autoDetectEnabled', e.target.checked)}
                aria-label="Enable auto-detect"
              />
            </div>
            <div className="setting-item">
              <div className="setting-info">
                <label>Default follow-up reminder</label>
                <span>Days after application to remind you to follow up</span>
              </div>
              <select value={settings.reminderDefaultDays} onChange={(e) => handleChange('reminderDefaultDays', parseInt(e.target.value))} aria-label="Default follow-up days">
                <option value={3}>3 days</option>
                <option value={7}>7 days</option>
                <option value={14}>14 days</option>
                <option value={30}>30 days</option>
              </select>
            </div>
            <div className="setting-item">
              <div className="setting-info">
                <label>Show notifications</label>
                <span>Browser notifications for follow-up reminders</span>
              </div>
              <input
                type="checkbox"
                checked={settings.showNotifications}
                onChange={(e) => handleChange('showNotifications', e.target.checked)}
                aria-label="Enable notifications"
              />
            </div>
          </div>

          <div className="settings-section">
            <h3>Appearance</h3>
            <div className="setting-item">
              <div className="setting-info">
                <label>Theme</label>
                <span>Color scheme for the dashboard</span>
              </div>
              <select value={settings.theme} onChange={(e) => handleChange('theme', e.target.value as Settings['theme'])} aria-label="Theme">
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
            <div className="setting-item">
              <div className="setting-info">
                <label>Compact view</label>
                <span>Smaller cards, more items per row</span>
              </div>
              <input
                type="checkbox"
                checked={settings.compactView}
                onChange={(e) => handleChange('compactView', e.target.checked)}
                aria-label="Compact view"
              />
            </div>
          </div>

          <div className="settings-section">
            <h3>Data</h3>
            <div className="setting-item">
              <div className="setting-info">
                <label>Default currency</label>
                <span>Currency symbol for salary ranges</span>
              </div>
              <select value={settings.currency} onChange={(e) => handleChange('currency', e.target.value)} aria-label="Default currency">
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="CAD">CAD (C$)</option>
                <option value="AUD">AUD (A$)</option>
              </select>
            </div>
          </div>

          <div className="settings-section danger-zone">
            <h3>Danger Zone</h3>
            <div className="setting-item">
              <div className="setting-info">
                <label>Clear all data</label>
                <span>Permanently delete all applications and settings</span>
              </div>
              <button className="btn btn--danger" onClick={async () => {
                if (confirm('This will delete ALL your job applications. Are you sure?')) {
                  await chrome.storage.local.clear();
                  onClose();
                }
              }}>
                Clear All Data
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================
// Main Options App
// ============================================

const OptionsApp: React.FC = () => {
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [jobs, setJobs] = useState<JobApplication[]>([]);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof jobStorage.getStats>> | null>(null);
  const [filter, setFilter] = useState<JobFilter>({
    status: 'all',
    source: 'all',
    sortBy: 'updatedDate',
    sortOrder: 'desc',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJob, setSelectedJob] = useState<JobApplication | null>(null);
  const [showExportImport, setShowExportImport] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showWelcome, setShowWelcome] = useState(false);

  const loadData = useCallback(async () => {
    const [allJobs, allStats] = await Promise.all([
      jobStorage.getFiltered(filter),
      jobStorage.getStats(),
    ]);
    setJobs(allJobs);
    setStats(allStats);
  }, [filter]);

  useEffect(() => {
    loadData();
    const unsubscribe = jobStorage.onChanged(() => loadData());
    return unsubscribe;
  }, [loadData]);

  // Check for welcome hash
  useEffect(() => {
    if (window.location.hash === '#welcome') {
      setShowWelcome(true);
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  // Apply theme from settings
  useEffect(() => {
    const updateTheme = () => {
      settingsStorage.get().then(s => {
        const root = document.documentElement;
        if (s.theme === 'dark') {
          root.classList.add('theme-dark');
        } else if (s.theme === 'light') {
          root.classList.remove('theme-dark');
        } else {
          // system - remove class, let prefers-color-scheme handle it
          root.classList.remove('theme-dark');
        }
      });
    };
    updateTheme();
  }, []);

  const filteredJobs = useMemo(() => {
    let result = jobs;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        j =>
          j.company.toLowerCase().includes(q) ||
          j.position.toLowerCase().includes(q) ||
          j.location?.toLowerCase().includes(q) ||
          j.notes?.toLowerCase().includes(q)
      );
    }
    return result;
  }, [jobs, searchQuery]);

  const jobsByStatus = useMemo(() => {
    const grouped: Record<JobStatus, JobApplication[]> = {
      wishlist: [],
      applied: [],
      screening: [],
      interviewing: [],
      offer: [],
      rejected: [],
      withdrawn: [],
      ghosted: [],
    };
    for (const job of filteredJobs) {
      grouped[job.status].push(job);
    }
    return grouped;
  }, [filteredJobs]);

  const handleJobClick = (job: JobApplication) => {
    if (job.id) {
      setSelectedJob(job);
    } else {
      setSelectedJob({ ...job, id: generateId() } as JobApplication);
    }
  };

  const handleSaveJob = async (job: JobApplication) => {
    await jobStorage.save(job);
    setSelectedJob(null);
  };

  const handleDeleteJob = async (id: string) => {
    if (confirm('Delete this application?')) {
      await jobStorage.delete(id);
      setSelectedJob(null);
    }
  };

  const handleStatusChange = async (id: string, status: JobStatus) => {
    const job = jobs.find(j => j.id === id);
    if (job) {
      await jobStorage.save({
        ...job,
        status,
        updatedDate: new Date().toISOString(),
        appliedDate: status !== 'wishlist' && !job.appliedDate ? new Date().toISOString() : job.appliedDate,
      });
    }
  };

  const handleOpenUrl = (url: string) => {
    window.open(url, '_blank');
  };

  const handleFilterChange = (newFilter: Partial<JobFilter>) => {
    setFilter(prev => ({ ...prev, ...newFilter }));
  };

  const newJob: JobApplication = {
    id: '',
    company: '',
    position: '',
    location: '',
    url: '',
    source: 'manual',
    status: 'wishlist',
    updatedDate: new Date().toISOString(),
    tags: [],
    metadata: {},
  };

  if (jobs.length === 0 && !showWelcome) {
    return (
      <div className="options-container" aria-label="Job Application Tracker Dashboard">
        <a href="#main-content" className="skip-to-content">
          Skip to main content
        </a>
        <header className="options-header">
          <div className="header-left">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3"></circle>
            </svg>
            <h1>Job Application Tracker</h1>
          </div>
          <div className="header-actions">
            <button className="btn btn--icon btn--ghost" onClick={() => setShowSettings(true)} title="Settings" aria-label="Settings">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </button>
            <button className="btn btn--icon btn--ghost" onClick={() => setShowExportImport(true)} title="Export/Import" aria-label="Export/Import">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="17 8 12 3 7 8"></polyline>
                <line x1="12" y1="3" x2="12" y2="15"></line>
              </svg>
            </button>
            <button className="btn btn--primary btn--large" onClick={() => handleJobClick(newJob)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
              Add Application
            </button>
          </div>
        </header>

        <main className="options-main" id="main-content">
          <EmptyState onAdd={() => handleJobClick(newJob)} />
        </main>

        <JobModal
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onSave={handleSaveJob}
          onDelete={handleDeleteJob}
        />
        <ExportImportDialog open={showExportImport} onClose={() => setShowExportImport(false)} />
        <SettingsDialog open={showSettings} onClose={() => setShowSettings(false)} />
        {showWelcome && (
          <div className="modal-overlay" onClick={() => setShowWelcome(false)}>
            <div className="modal large" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
              <div className="modal-header">
                <h2 id="welcome-title">Welcome to Job Application Tracker! 🎉</h2>
              </div>
              <div className="welcome-content">
                <p>Track your job applications across LinkedIn, Indeed, Glassdoor, and more.</p>
                <h4>Key Features:</h4>
                <ul>
                  <li>📋 <strong>Kanban Board</strong> - Drag-and-drop style status tracking</li>
                  <li>🔍 <strong>Auto-detect</strong> - Extract job data from job sites automatically</li>
                  <li>📝 <strong>Rich Notes</strong> - Keep interview details, contacts, follow-ups</li>
                  <li>🔔 <strong>Reminders</strong> - Never miss a follow-up deadline</li>
                  <li>📊 <strong>Statistics</strong> - Track response rates, interviews, offers</li>
                  <li>💾 <strong>Export/Import</strong> - CSV and JSON for backup</li>
                  <li>🔒 <strong>Local-first</strong> - Your data stays on your device</li>
                </ul>
                <p><strong>Right-click any job posting</strong> → "Save this job posting" to quickly add it.</p>
                <p><strong>Keyboard shortcut:</strong> Alt+J to open the popup</p>
                <button className="btn btn--primary" onClick={() => setShowWelcome(false)} style={{ marginTop: 'var(--space-4)' }}>
                  Get Started
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="options-container" aria-label="Job Application Tracker Dashboard">
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>
      <header className="options-header">
        <div className="header-left">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
            <circle cx="12" cy="10" r="3"></circle>
          </svg>
          <h1>Job Application Tracker</h1>
        </div>
        <div className="header-actions">
          <button className="btn btn--icon btn--ghost" onClick={() => setShowSettings(true)} title="Settings" aria-label="Settings">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
          </button>
          <button className="btn btn--icon btn--ghost" onClick={() => setShowExportImport(true)} title="Export/Import" aria-label="Export/Import">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="17 8 12 3 7 8"></polyline>
              <line x1="12" y1="3" x2="12" y2="15"></line>
            </svg>
          </button>
          <button className="btn btn--primary btn--large" onClick={() => handleJobClick(newJob)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19"></line>
              <line x1="5" y1="12" x2="19" y2="12"></line>
            </svg>
            Add Application
          </button>
        </div>
      </header>

      {stats && <StatsCards stats={stats} />}

      <div className="toolbar">
        <div className="toolbar-left">
          <div className="search-box">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input
              type="text"
              className="form-field-input"
              placeholder="Search applications..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search applications"
            />
          </div>

          <div className="filter-group">
            <select value={filter.status} onChange={(e) => handleFilterChange({ status: e.target.value as JobFilter['status'] })} aria-label="Filter by status">
              <option value="all">All Statuses</option>
              {STATUS_ORDER.map((s: JobStatus) => (
                <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
              ))}
            </select>
            <select value={filter.source} onChange={(e) => handleFilterChange({ source: e.target.value as JobFilter['source'] })} aria-label="Filter by source">
              <option value="all">All Sources</option>
              {(Object.entries(SOURCE_CONFIG) as [JobSource, { label: string; icon: string }][]).map(([key, config]) => (
                <option key={key} value={key}>{config.label}</option>
              ))}
            </select>
            <select value={filter.sortBy} onChange={(e) => handleFilterChange({ sortBy: e.target.value as JobFilter['sortBy'] })} aria-label="Sort by">
              <option value="updatedDate">Recently Updated</option>
              <option value="appliedDate">Applied Date</option>
              <option value="company">Company</option>
              <option value="position">Position</option>
              <option value="status">Status</option>
            </select>
            <select value={filter.sortOrder} onChange={(e) => handleFilterChange({ sortOrder: e.target.value as JobFilter['sortOrder'] })} aria-label="Sort order">
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>
        </div>

        <div className="toolbar-right">
          <button className={`view-btn ${view === 'kanban' ? 'active' : ''}`} onClick={() => setView('kanban')} title="Kanban Board" aria-label="Kanban Board">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1"></rect>
              <rect x="14" y="3" width="7" height="7" rx="1"></rect>
              <rect x="3" y="14" width="7" height="7" rx="1"></rect>
              <rect x="14" y="14" width="7" height="7" rx="1"></rect>
            </svg>
          </button>
          <button className={`view-btn ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')} title="List View" aria-label="List View">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="8" y1="6" x2="21" y2="6"></line>
              <line x1="8" y1="12" x2="21" y2="12"></line>
              <line x1="8" y1="18" x2="21" y2="18"></line>
              <line x1="3" y1="6" x2="3.01" y2="6"></line>
              <line x1="3" y1="12" x2="3.01" y2="12"></line>
              <line x1="3" y1="18" x2="3.01" y2="18"></line>
            </svg>
          </button>
        </div>
      </div>

      <main className="options-main" id="main-content">
        {view === 'kanban' ? (
          <div className="kanban-board">
            {STATUS_ORDER.map(status => (
              <KanbanColumn
                key={status}
                status={status}
                jobs={jobsByStatus[status]}
                onJobClick={handleJobClick}
                onStatusChange={handleStatusChange}
                onDelete={handleDeleteJob}
                onOpenUrl={handleOpenUrl}
              />
            ))}
          </div>
        ) : (
          <div className="list-view">
            {filteredJobs.length === 0 ? (
              <EmptyState onAdd={() => handleJobClick(newJob)} />
            ) : (
              filteredJobs.map(job => (
                <JobCard
                  key={job.id}
                  job={job}
                  onClick={() => handleJobClick(job)}
                  onStatusChange={handleStatusChange}
                  onDelete={handleDeleteJob}
                  onOpenUrl={handleOpenUrl}
                />
              ))
            )}
          </div>
        )}
      </main>

      <JobModal
        job={selectedJob}
        onClose={() => setSelectedJob(null)}
        onSave={handleSaveJob}
        onDelete={handleDeleteJob}
      />

      <ExportImportDialog open={showExportImport} onClose={() => setShowExportImport(false)} />
      <SettingsDialog open={showSettings} onClose={() => setShowSettings(false)} />

      {showWelcome && (
        <div className="modal-overlay" onClick={() => setShowWelcome(false)}>
          <div className="modal large" onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="welcome-title">
            <div className="modal-header">
              <h2 id="welcome-title">Welcome to Job Application Tracker! 🎉</h2>
            </div>
            <div className="welcome-content">
              <p>Track your job applications across LinkedIn, Indeed, Glassdoor, and more.</p>
              <h4>Key Features:</h4>
              <ul>
                <li>📋 <strong>Kanban Board</strong> - Drag-and-drop style status tracking</li>
                <li>🔍 <strong>Auto-detect</strong> - Extract job data from job sites automatically</li>
                <li>📝 <strong>Rich Notes</strong> - Keep interview details, contacts, follow-ups</li>
                <li>🔔 <strong>Reminders</strong> - Never miss a follow-up deadline</li>
                <li>📊 <strong>Statistics</strong> - Track response rates, interviews, offers</li>
                <li>💾 <strong>Export/Import</strong> - CSV and JSON for backup</li>
                <li>🔒 <strong>Local-first</strong> - Your data stays on your device</li>
              </ul>
              <p><strong>Right-click any job posting</strong> → "Save this job posting" to quickly add it.</p>
              <p><strong>Keyboard shortcut:</strong> Alt+J to open the popup</p>
              <button className="btn btn--primary" onClick={() => setShowWelcome(false)} style={{ marginTop: 'var(--space-4)' }}>
                Get Started
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Render
const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<OptionsApp />);
}
