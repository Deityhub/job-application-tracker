/**
 * Popup UI for Job Application Tracker
 * Quick view and add functionality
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

// Components
const StatusBadge: React.FC<{ status: JobStatus }> = ({ status }) => {
  const config = STATUS_CONFIG[status as JobStatus];
  return (
    <span
      className="status-badge"
      style={{ backgroundColor: `var(--color-${config.color}-100)`, color: `var(--color-${config.color}-700)` }}
    >
      {config.label}
    </span>
  );
};

const SourceBadge: React.FC<{ source: JobSource }> = ({ source }) => {
  const config = SOURCE_CONFIG[source];
  return (
    <span className="source-badge" style={{ backgroundColor: `var(--color-gray-100)`, color: `var(--color-gray-700)` }}>
      {config.label}
    </span>
  );
};

const JobCard: React.FC<{
  job: JobApplication;
  onClick: () => void;
  onStatusChange: (status: JobStatus) => void;
}> = ({ job, onClick, onStatusChange }) => {
  const daysUntil = job.followUpDate
    ? Math.ceil((new Date(job.followUpDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  return (
    <div className="job-card" onClick={onClick}>
      <div className="job-card-header">
        <div className="job-info">
          <h3 className="job-title">{job.position}</h3>
          <p className="job-company">{job.company}</p>
        </div>
        <StatusBadge status={job.status} />
      </div>
      <div className="job-meta">
        {job.location && (
          <span className="meta-item">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
              <circle cx="12" cy="10" r="3"></circle>
            </svg>
            {job.location}
          </span>
        )}
        <span className="meta-item">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
            <line x1="16" y1="2" x2="16" y2="6"></line>
            <line x1="8" y1="2" x2="8" y2="6"></line>
            <line x1="3" y1="10" x2="21" y2="10"></line>
          </svg>
          {formatRelativeDate(job.appliedDate || job.updatedDate)}
        </span>
        {daysUntil !== null && (
          <span className={`meta-item followup ${daysUntil < 0 ? 'overdue' : daysUntil <= 3 ? 'soon' : ''}`}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
            {daysUntil < 0 ? `${Math.abs(daysUntil)}d overdue` : daysUntil === 0 ? 'Due today' : `${daysUntil}d left`}
          </span>
        )}
      </div>
      <div className="job-footer">
        <SourceBadge source={job.source} />
        <select
          className="status-select"
          value={job.status}
          onChange={(e) => onStatusChange(e.target.value as JobStatus)}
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
  }, []);

  return (
    <form className="add-job-form" onSubmit={handleSubmit}>
      <div className="form-header">
        <h2>Add Job Application</h2>
        <button type="button" className="close-btn" onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      {errors.length > 0 && (
        <div className="errors">
          {errors.map((err, i) => <div key={i}>{err}</div>)}
        </div>
      )}

      <div className="form-grid">
        <div className="form-field">
          <label htmlFor="company">Company *</label>
          <input
            id="company"
            type="text"
            value={formData.company}
            onChange={(e) => handleChange('company', e.target.value)}
            placeholder="e.g., Google"
            required
          />
        </div>
        <div className="form-field">
          <label htmlFor="position">Position *</label>
          <input
            id="position"
            type="text"
            value={formData.position}
            onChange={(e) => handleChange('position', e.target.value)}
            placeholder="e.g., Software Engineer"
            required
          />
        </div>
        <div className="form-field">
          <label htmlFor="location">Location</label>
          <input
            id="location"
            type="text"
            value={formData.location}
            onChange={(e) => handleChange('location', e.target.value)}
            placeholder="e.g., San Francisco, CA"
          />
        </div>
        <div className="form-field">
          <label htmlFor="url">Job URL</label>
          <input
            id="url"
            type="url"
            value={formData.url}
            onChange={(e) => handleChange('url', e.target.value)}
            placeholder="https://..."
          />
        </div>
        <div className="form-field">
          <label htmlFor="status">Status</label>
          <select
            id="status"
            value={formData.status}
            onChange={(e) => handleChange('status', e.target.value)}
          >
            {STATUS_ORDER.map((s: JobStatus) => (
              <option key={s} value={s}>{STATUS_CONFIG[s].label}</option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="source">Source</label>
          <select
            id="source"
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
        <label htmlFor="notes">Notes</label>
        <textarea
          id="notes"
          value={formData.notes}
          onChange={(e) => handleChange('notes', e.target.value)}
          placeholder="Interview details, contact info, follow-up notes..."
          rows={3}
        />
      </div>

      <div className="form-grid">
        <div className="form-field">
          <label htmlFor="salaryRange">Salary Range</label>
          <input
            id="salaryRange"
            type="text"
            value={formData.salaryRange}
            onChange={(e) => handleChange('salaryRange', e.target.value)}
            placeholder="e.g., $120k - $150k"
          />
        </div>
        <div className="form-field">
          <label htmlFor="contactPerson">Contact Person</label>
          <input
            id="contactPerson"
            type="text"
            value={formData.contactPerson}
            onChange={(e) => handleChange('contactPerson', e.target.value)}
            placeholder="Recruiter/hiring manager name"
          />
        </div>
        <div className="form-field">
          <label htmlFor="contactEmail">Contact Email</label>
          <input
            id="contactEmail"
            type="email"
            value={formData.contactEmail}
            onChange={(e) => handleChange('contactEmail', e.target.value)}
            placeholder="recruiter@company.com"
          />
        </div>
        <div className="form-field">
          <label htmlFor="followUpDate">Follow-up Date</label>
          <input
            id="followUpDate"
            type="date"
            value={formData.followUpDate ? formData.followUpDate.split('T')[0] : ''}
            onChange={(e) => handleChange('followUpDate', e.target.value)}
          />
        </div>
        <div className="form-field">
          <label htmlFor="tags">Tags (comma-separated)</label>
          <input
            id="tags"
            type="text"
            value={formData.tags?.join(', ') || ''}
            onChange={(e) => handleChange('tags', e.target.value)}
            placeholder="frontend, react, remote"
          />
        </div>
      </div>

      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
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

const EmptyState: React.FC<{ onAdd: () => void }> = ({ onAdd }) => (
  <div className="empty-state">
    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
      <circle cx="12" cy="10" r="3"></circle>
    </svg>
    <h3>No applications yet</h3>
    <p>Start tracking your job applications</p>
    <button className="btn btn-primary" onClick={onAdd}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <line x1="12" y1="5" x2="12" y2="19"></line>
        <line x1="5" y1="12" x2="19" y2="12"></line>
      </svg>
      Add First Application
    </button>
  </div>
);

const StatsBar: React.FC<{ stats: Awaited<ReturnType<typeof jobStorage.getStats>> }> = ({ stats }) => (
  <div className="stats-bar">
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
    <div className="popup-container">
      <header className="popup-header">
        <div className="header-left">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
            <circle cx="12" cy="10" r="3"></circle>
          </svg>
          <h1>Job Tracker</h1>
        </div>
        <div className="header-actions">
          <button className="icon-btn" onClick={() => chrome.runtime.openOptionsPage()} title="Open full dashboard">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="2" y="3" width="20" height="14" rx="2"></rect>
              <path d="M8 21h8"></path>
              <path d="M12 17v4"></path>
            </svg>
          </button>
        </div>
      </header>

      {stats && <StatsBar stats={stats} />}

      <div className="search-bar">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
        <input
          type="text"
          placeholder="Search applications..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>

      <div className="filter-tabs">
        {(['all', 'wishlist', 'applied', 'screening', 'interviewing', 'offer'] as const).map((status) => (
          <button
            key={status}
            className={`filter-tab ${filter.status === status ? 'active' : ''}`}
            onClick={() => setFilter(prev => ({ ...prev, status }))}
          >
            {status === 'all' ? 'All' : STATUS_CONFIG[status as JobStatus].label}
          </button>
        ))}
      </div>

      <div className="job-list">
        {filteredJobs.length === 0 ? (
          <EmptyState onAdd={() => setShowAddForm(true)} />
        ) : (
          filteredJobs.map((job: JobApplication) => (
            <JobCard
              key={job.id}
              job={job}
              onClick={() => handleOpenJob(job)}
              onStatusChange={(status) => handleStatusChange(job.id, status)}
            />
          ))
        )}
      </div>

      <footer className="popup-footer">
        <button className="btn btn-primary" onClick={() => setShowAddForm(true)}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          Add Application
        </button>
        <button className="btn btn-ghost" onClick={() => chrome.runtime.openOptionsPage()}>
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