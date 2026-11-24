/**
 * Popup UI for Job Application Tracker
 * Quick view and add functionality
 * Built with WCAG 2.1 AA accessibility standards
 */

import React, { useState, useEffect, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import {
  jobStorage,
  type JobApplication,
  type JobStatus,
  type JobFilter,
  type JobSource,
} from '@shared/storage';
import {
  formatRelativeDate,
  generateId,
  validateJobApplication,
  detectSourceFromUrl,
  type JobApplicationInput,
} from '@shared/utils';
import { STATUS_CONFIG, STATUS_ORDER, SOURCE_CONFIG } from '@shared/types';
import './styles.css';

// ── Status Badge ──
const StatusBadge: React.FC<{ status: JobStatus }> = ({ status }) => {
  const config = STATUS_CONFIG[status as JobStatus];
  const badgeVariant = `badge--${status}`;
  return (
    <span
      className={`badge badge--filled ${badgeVariant}`}
      aria-label={`Status: ${config.label}`}
    >
      {config.label}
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
}> = ({ job, onClick, onStatusChange }) => {
  const daysUntil = job.followUpDate
    ? Math.ceil((new Date(job.followUpDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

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
        <span className="meta-item" aria-label={`Applied: ${formatRelativeDate(job.appliedDate || job.updatedDate)}`}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          {formatRelativeDate(job.appliedDate || job.updatedDate)}
        </span>
        {daysUntil !== null && (
          <span
            className={`meta-item followup ${daysUntil < 0 ? 'overdue' : daysUntil <= 3 ? 'soon' : ''}`}
            aria-label={daysUntil < 0 ? `${Math.abs(daysUntil)} days overdue` : daysUntil === 0 ? 'Due today' : `${daysUntil} days left`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            {daysUntil < 0 ? `${Math.abs(daysUntil)}d overdue` : daysUntil === 0 ? 'Due today' : `${daysUntil}d left`}
          </span>
        )}
      </div>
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
      </div>
    </div>
  );
};

// ── Add Job Form ──
const AddJobForm: React.FC<{ onClose: () => void; onSave: () => void }> = ({ onClose, onSave }) => {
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateJobApplication(formData);
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSubmitting(true);
    try {
      const app = {
        ...formData,
        id: generateId(),
        source: formData.source || 'manual',
        status: formData.status || 'wishlist',
        appliedDate: formData.status !== 'wishlist' ? new Date().toISOString() : undefined,
        updatedDate: new Date().toISOString(),
        tags: formData.tags?.map(t => t.trim().toLowerCase()).filter(Boolean) || [],
      };
      await jobStorage.save(app);
      onSave();
      onClose();
    } catch {
      setErrors(['Failed to save application']);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChange = (field: keyof JobApplicationInput, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors.length) setErrors([]);
  };

  // Try to pre-fill from current tab
  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (tab.url && tab.title && !formData.company && !formData.position) {
        const source = detectSourceFromUrl(tab.url);
        const { company, position } = parseTitleFromTab(tab.title, source);
        setFormData(prev => ({
          ...prev,
          company: prev.company || company,
          position: prev.position || position,
          url: prev.url || tab.url!,
          source,
        }));
      }
    });
  }, [formData.company, formData.position]);

  return (
    <form className="add-job-form" onSubmit={handleSubmit} noValidate>
      <div className="form-header">
        <h2>Add Job Application</h2>
        <button
          type="button"
          className="close-btn btn btn--icon btn--ghost"
          onClick={onClose}
          aria-label="Close form"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      {errors.length > 0 && (
        <div className="errors" role="alert" aria-live="polite">
          {errors.map((err, i) => (
            <div key={i} role="alertitem">
              {err}
            </div>
          ))}
        </div>
      )}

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
          rows={3}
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
            value={formData.followUpDate ? formData.followUpDate.split('T')[0] : ''}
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
        <button
          type="button"
          className="btn btn--secondary"
          onClick={onClose}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn--primary"
          disabled={submitting}
        >
          {submitting ? 'Saving...' : 'Save Application'}
        </button>
      </div>
    </form>
  );
};

function parseTitleFromTab(title: string, source: string): { company: string; position: string } {
  const patterns = [
    /^(.+?)\s+(?:at|@)\s+(.+?)(?:\s*[-|]\s*.*)?$/i,
    /^(.+?)\s*[-|]\s*(.+?)(?:\s*[-|]\s*.*)?$/,
  ];

  for (const pattern of patterns) {
    const match = title.match(pattern);
    if (match) {
      if (source === 'linkedin') {
        return { position: match[1].trim(), company: match[2].trim() };
      }
      return { position: match[1].trim(), company: match[2].trim() };
    }
  }

  const parts = title.split(/\s+(?:at|@)\s+|\s*[-|]\s+/);
  if (parts.length >= 2) {
    return { position: parts[0].trim(), company: parts[1].trim() };
  }
  return { position: title, company: 'Unknown Company' };
}

// ── Empty State ──
const EmptyState: React.FC<{ onAdd: () => void }> = ({ onAdd }) => (
  <div className="empty-state">
    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
      <circle cx="12" cy="10" r="3"></circle>
    </svg>
    <h3>No applications yet</h3>
    <p>Start tracking your job applications</p>
    <button className="btn btn--primary btn--large" onClick={onAdd}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <line x1="12" y1="5" x2="12" y2="19"></line>
        <line x1="5" y1="12" x2="19" y2="12"></line>
      </svg>
      Add First Application
    </button>
  </div>
);

// ── Stats Bar ──
const StatsBar: React.FC<{ stats: Awaited<ReturnType<typeof jobStorage.getStats>> }> = ({ stats }) => (
  <div className="stats-bar" aria-label="Application statistics">
    <div className="stat">
      <span className="stat-value">{stats.total}</span>
      <span className="stat-label">Total</span>
    </div>
    <div className="stat">
      <span className="stat-value">{stats.byStatus.interviewing || 0}</span>
      <span className="stat-label">Interviewing</span>
    </div>
    <div className="stat">
      <span className="stat-value">{stats.byStatus.offer || 0}</span>
      <span className="stat-label">Offers</span>
    </div>
    <div className="stat">
      <span className="stat-value">{Math.round(stats.responseRate * 100)}%</span>
      <span className="stat-label">Response Rate</span>
    </div>
  </div>
);

// Main Popup Component
const PopupApp: React.FC = () => {
  const [jobs, setJobs] = useState<JobApplication[]>([]);
  const [filteredJobs, setFilteredJobs] = useState<JobApplication[]>([]);
  const [stats, setStats] = useState<Awaited<ReturnType<typeof jobStorage.getStats>> | null>(null);
  const [filter, setFilter] = useState<JobFilter>({ status: 'all', sortBy: 'updatedDate', sortOrder: 'desc' });
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const loadData = useCallback(async () => {
    const [allJobs, allStats] = await Promise.all([
      jobStorage.getFiltered(filter),
      jobStorage.getStats(),
    ]);
    setJobs(allJobs);
    setFilteredJobs(allJobs);
    setStats(allStats);
  }, [filter]);

  useEffect(() => {
    loadData();
    const unsubscribe = jobStorage.onChanged(() => loadData());
    return unsubscribe;
  }, [loadData]);

  useEffect(() => {
    let result = jobs;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      result = result.filter(
        j =>
          j.company.toLowerCase().includes(q) ||
          j.position.toLowerCase().includes(q) ||
          j.location?.toLowerCase().includes(q)
      );
    }
    setFilteredJobs(result);
  }, [jobs, searchQuery]);

  const handleStatusChange = async (jobId: string, newStatus: JobStatus) => {
    const job = jobs.find(j => j.id === jobId);
    if (job) {
      await jobStorage.save({
        ...job,
        status: newStatus,
        updatedDate: new Date().toISOString(),
        appliedDate: newStatus !== 'wishlist' && !job.appliedDate ? new Date().toISOString() : job.appliedDate,
      });
    }
  };

  const handleOpenJob = (job: JobApplication) => {
    if (job.url) {
      chrome.tabs.create({ url: job.url });
    }
  };

  if (showAddForm) {
    return <AddJobForm onClose={() => setShowAddForm(false)} onSave={loadData} />;
  }

  return (
    <div className="popup-container" aria-label="Job Application Tracker">
      <a href="#main-content" className="skip-to-content">
        Skip to main content
      </a>
      <header className="popup-header">
        <div className="header-left">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
            <circle cx="12" cy="10" r="3"></circle>
          </svg>
          <h1>Job Tracker</h1>
        </div>
        <div className="header-actions">
          <button
            className="btn btn--icon btn--ghost"
            onClick={() => chrome.runtime.openOptionsPage()}
            title="Open full dashboard"
            aria-label="Open full dashboard"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="2" y="3" width="20" height="14" rx="2"></rect>
              <path d="M8 21h8"></path>
              <path d="M12 17v4"></path>
            </svg>
          </button>
        </div>
      </header>

      {stats && <StatsBar stats={stats} />}

      <div className="search-bar" id="main-content">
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

      <div className="filter-tabs" role="tablist" aria-label="Filter by status">
        {(['all', 'wishlist', 'applied', 'screening', 'interviewing', 'offer'] as const).map((status) => (
          <button
            key={status}
            role="tab"
            aria-selected={filter.status === status}
            className={`filter-tab ${filter.status === status ? 'active' : ''}`}
            onClick={() => setFilter(prev => ({ ...prev, status }))}
          >
            {status === 'all' ? 'All' : STATUS_CONFIG[status as JobStatus].label}
          </button>
        ))}
      </div>

      <div className="job-list" aria-live="polite">
        {filteredJobs.length === 0 ? (
          <EmptyState onAdd={() => setShowAddForm(true)} />
        ) : (
          filteredJobs.map((job: JobApplication) => (
            <JobCard
              key={job.id}
              job={job}
              onClick={() => handleOpenJob(job)}
              onStatusChange={handleStatusChange}
            />
          ))
        )}
      </div>

      <footer className="popup-footer">
        <button className="btn btn--primary btn--large" onClick={() => setShowAddForm(true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add Application
        </button>
        <button
          className="btn btn--ghost"
          onClick={() => chrome.runtime.openOptionsPage()}
          aria-label="Open Dashboard"
        >
          Open Dashboard
        </button>
      </footer>
    </div>
  );
};

// Render
const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<PopupApp />);
}
