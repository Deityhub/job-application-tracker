/**
 * Content Scripts for Job Site Auto-Detection
 * Extracts job data from popular job sites
 */

import type { JobApplicationInput, JobSource } from '@shared/types';

// Site-specific extractors
interface JobExtractor {
  canExtract: () => boolean;
  extract: () => JobApplicationInput | null;
}

const extractors: Record<JobSource, JobExtractor> = {
  linkedin: {
    canExtract: () => window.location.hostname.includes('linkedin.com') && window.location.pathname.includes('/jobs/'),
    extract: () => extractLinkedInJob(),
  },
  indeed: {
    canExtract: () => window.location.hostname.includes('indeed.com') && window.location.pathname.includes('/viewjob'),
    extract: () => extractIndeedJob(),
  },
  glassdoor: {
    canExtract: () => window.location.hostname.includes('glassdoor.com') && window.location.pathname.includes('/job-listing'),
    extract: () => extractGlassdoorJob(),
  },
  wellfound: {
    canExtract: () => window.location.hostname.includes('wellfound.com') && window.location.pathname.includes('/jobs/'),
    extract: () => extractWellfoundJob(),
  },
  lever: {
    canExtract: () => window.location.hostname.includes('lever.co') || window.location.hostname.includes('jobs.lever.co'),
    extract: () => extractLeverJob(),
  },
  greenhouse: {
    canExtract: () => window.location.hostname.includes('greenhouse.io') || window.location.hostname.includes('boards.greenhouse.io'),
    extract: () => extractGreenhouseJob(),
  },
  workday: {
    canExtract: () => window.location.hostname.includes('workday.com') || window.location.pathname.includes('/jobs/'),
    extract: () => extractWorkdayJob(),
  },
  'company-site': {
    canExtract: () => false, // Generic fallback
    extract: () => null,
  },
  referral: {
    canExtract: () => false,
    extract: () => null,
  },
  other: {
    canExtract: () => false,
    extract: () => null,
  },
  manual: {
    canExtract: () => false,
    extract: () => null,
  },
};

// Main extraction function
function extractJobData(): JobApplicationInput | null {
  for (const [source, extractor] of Object.entries(extractors)) {
    if (extractor.canExtract()) {
      try {
        const data = extractor.extract();
        if (data) {
          data.source = source as JobSource;
          return data;
        }
      } catch (error) {
        console.error(`[JobTracker] Extraction failed for ${source}:`, error);
      }
    }
  }
  return null;
}

// LinkedIn job extraction
function extractLinkedInJob(): JobApplicationInput | null {
  try {
    // Job title
    const titleEl = document.querySelector('h1.top-card-layout__title, h1.job-title, h1[data-test-job-title]');
    const title = titleEl?.textContent?.trim();

    // Company
    const companyEl = document.querySelector('a.topcard__org-name-link, span.topcard__flavor, [data-test-company-name]');
    const company = companyEl?.textContent?.trim();

    // Location
    const locationEl = document.querySelector('span.topcard__flavor--bullet, [data-test-job-location]');
    const location = locationEl?.textContent?.trim();

    // Description
    const descEl = document.querySelector('div.show-more-less-html__markup, div.description__text, [data-test-job-description]');
    const description = descEl?.textContent?.trim();

    // Salary (if available)
    const salaryEl = document.querySelector('[data-test-salary], .salary');
    const salary = salaryEl?.textContent?.trim();

    if (!title || !company) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from LinkedIn:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from LinkedIn',
      salaryRange: salary,
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Indeed job extraction
function extractIndeedJob(): JobApplicationInput | null {
  try {
    // Job title
    const titleEl = document.querySelector('h1.jobsearch-JobInfoHeader-title, h1[data-testid="job-title"]');
    const title = titleEl?.textContent?.trim();

    // Company
    const companyEl = document.querySelector('div[data-company-name="true"], .jobsearch-CompanyInfoContainer a, [data-testid="company-name"]');
    const company = companyEl?.textContent?.trim();

    // Location
    const locationEl = document.querySelector('[data-testid="job-location"], .jobsearch-JobInfoHeader-subtitle div');
    const location = locationEl?.textContent?.trim();

    // Description
    const descEl = document.querySelector('#jobDescriptionText, [data-testid="job-description"]');
    const description = descEl?.textContent?.trim();

    // Salary
    const salaryEl = document.querySelector('[data-testid="salary-info"], .jobsearch-JobMetadataHeader-item');
    const salary = salaryEl?.textContent?.trim();

    if (!title || !company) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from Indeed:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from Indeed',
      salaryRange: salary,
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Glassdoor job extraction
function extractGlassdoorJob(): JobApplicationInput | null {
  try {
    const titleEl = document.querySelector('h1[data-test="job-title"], .job-title');
    const title = titleEl?.textContent?.trim();

    const companyEl = document.querySelector('[data-test="employer-name"], .employer-name');
    const company = companyEl?.textContent?.trim();

    const locationEl = document.querySelector('[data-test="job-location"], .job-location');
    const location = locationEl?.textContent?.trim();

    const descEl = document.querySelector('[data-test="job-description], .job-description');
    const description = descEl?.textContent?.trim();

    const salaryEl = document.querySelector('[data-test="salary-estimate], .salary-estimate');
    const salary = salaryEl?.textContent?.trim();

    if (!title || !company) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from Glassdoor:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from Glassdoor',
      salaryRange: salary,
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Wellfound (AngelList) job extraction
function extractWellfoundJob(): JobApplicationInput | null {
  try {
    const titleEl = document.querySelector('h1[data-test="job-title], .job-title');
    const title = titleEl?.textContent?.trim();

    const companyEl = document.querySelector('[data-test="company-name], .company-name');
    const company = companyEl?.textContent?.trim();

    const locationEl = document.querySelector('[data-test="location], .location');
    const location = locationEl?.textContent?.trim();

    const descEl = document.querySelector('[data-test="description], .description');
    const description = descEl?.textContent?.trim();

    const salaryEl = document.querySelector('[data-test="salary], .salary');
    const salary = salaryEl?.textContent?.trim();

    if (!title || !company) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from Wellfound:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from Wellfound',
      salaryRange: salary,
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Lever job extraction
function extractLeverJob(): JobApplicationInput | null {
  try {
    const titleEl = document.querySelector('h1.posting-headline, h2.posting-headline');
    const title = titleEl?.textContent?.trim();

    const companyEl = document.querySelector('.posting-company, .company-name');
    const company = companyEl?.textContent?.trim();

    const locationEl = document.querySelector('.posting-categories .location, .location');
    const location = locationEl?.textContent?.trim();

    const descEl = document.querySelector('.posting-description, .description, .content');
    const description = descEl?.textContent?.trim();

    const salaryEl = document.querySelector('.posting-salary, .salary');
    const salary = salaryEl?.textContent?.trim();

    if (!title || !company) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from Lever:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from Lever',
      salaryRange: salary,
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Greenhouse job extraction
function extractGreenhouseJob(): JobApplicationInput | null {
  try {
    const titleEl = document.querySelector('h1.app-title, h1#job-title');
    const title = titleEl?.textContent?.trim();

    const companyEl = document.querySelector('.company-name, .app-company');
    const company = companyEl?.textContent?.trim();

    const locationEl = document.querySelector('.location, .job-location');
    const location = locationEl?.textContent?.trim();

    const descEl = document.querySelector('#content, .job-description, .content');
    const description = descEl?.textContent?.trim();

    const salaryEl = document.querySelector('.salary, .compensation');
    const salary = salaryEl?.textContent?.trim();

    if (!title || !company) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from Greenhouse:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from Greenhouse',
      salaryRange: salary,
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Workday job extraction (generic)
function extractWorkdayJob(): JobApplicationInput | null {
  try {
    // Workday sites vary heavily, try common selectors
    const titleEl = document.querySelector('[data-automation-id="job-title], h1.job-title, .job-title');
    const title = titleEl?.textContent?.trim();

    const companyEl = document.querySelector('[data-automation-id="company-name], .company-name');
    const company = companyEl?.textContent?.trim() || 'Workday Hosted';

    const locationEl = document.querySelector('[data-automation-id="location], .location, .job-location');
    const location = locationEl?.textContent?.trim();

    const descEl = document.querySelector('[data-automation-id="job-description], .job-description, .description');
    const description = descEl?.textContent?.trim();

    if (!title) return null;

    return {
      company,
      position: title,
      location,
      url: window.location.href,
      notes: description ? `Auto-extracted from Workday:\n\n${description.slice(0, 2000)}` : 'Auto-extracted from Workday',
      appliedDate: new Date().toISOString(),
      status: 'wishlist',
    };
  } catch {
    return null;
  }
}

// Listen for messages from background/popup
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'EXTRACT_JOB_DATA') {
    const data = extractJobData();
    sendResponse({ success: !!data, data });
    return true;
  }

  if (message.type === 'SHOW_SAVE_CONFIRMATION') {
    showSaveConfirmation(message.data);
    sendResponse({ success: true });
    return true;
  }

  return false;
});

// Show save confirmation overlay
function showSaveConfirmation(data: JobApplicationInput): void {
  // Remove existing overlay
  const existing = document.getElementById('job-tracker-overlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'job-tracker-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 20px;
    right: 20px;
    z-index: 2147483647;
    background: white;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04);
    padding: 16px;
    max-width: 360px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.5;
  `;

  overlay.innerHTML = `
    <div style="display: flex; align-items: flex-start; gap: 12px;">
      <div style="flex: 1;">
        <div style="font-weight: 600; color: #0f172a; font-size: 16px; margin-bottom: 4px;">
          Save this job?
        </div>
        <div style="color: #475569; font-size: 13px; margin-bottom: 8px;">
          <strong>${escapeHtml(data.position)}</strong> at <strong>${escapeHtml(data.company)}</strong>
        </div>
        ${data.location ? `<div style="color: #64748b; font-size: 12px; margin-bottom: 8px;">📍 ${escapeHtml(data.location)}</div>` : ''}
        ${data.salaryRange ? `<div style="color: #059669; font-size: 12px; margin-bottom: 8px;">💰 ${escapeHtml(data.salaryRange)}</div>` : ''}
        <div style="display: flex; gap: 8px;">
          <button id="jt-save-btn" style="
            flex: 1;
            background: #0ea5e9;
            color: white;
            border: none;
            border-radius: 8px;
            padding: 8px 16px;
            font-weight: 500;
            cursor: pointer;
            font-size: 13px;
          ">Save to Job Tracker</button>
          <button id="jt-dismiss-btn" style="
            flex: 1;
            background: #f1f5f9;
            color: #475569;
            border: none;
            border-radius: 8px;
            padding: 8px 16px;
            font-weight: 500;
            cursor: pointer;
            font-size: 13px;
          ">Dismiss</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  // Event listeners
  overlay.querySelector('#jt-save-btn')?.addEventListener('click', async () => {
    await saveJobFromOverlay(data);
    overlay.remove();
  });

  overlay.querySelector('#jt-dismiss-btn')?.addEventListener('click', () => {
    overlay.remove();
  });

  // Auto-dismiss after 30 seconds
  setTimeout(() => {
    if (overlay.parentNode) overlay.remove();
  }, 30000);
}

async function saveJobFromOverlay(data: JobApplicationInput): Promise<void> {
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'SAVE_APPLICATION',
      payload: {
        ...data,
        id: crypto.randomUUID(),
        updatedDate: new Date().toISOString(),
      },
    });

    if (response.success) {
      showToast('Job saved successfully!');
    } else {
      showToast('Failed to save job', 'error');
    }
  } catch {
    showToast('Failed to save job', 'error');
  }
}

function showToast(message: string, type: 'success' | 'error' = 'success'): void {
  const existing = document.getElementById('job-tracker-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'job-tracker-toast';
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    z-index: 2147483647;
    background: ${type === 'success' ? '#059669' : '#dc2626'};
    color: white;
    padding: 12px 20px;
    border-radius: 8px;
    box-shadow: 0 10px 15px -3px rgba(0,0,0,0.1);
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    font-size: 14px;
    font-weight: 500;
    animation: slideIn 0.3s ease-out;
  `;
  toast.textContent = message;

  // Add animation style
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideIn {
      from { opacity: 0; transform: translateY(20px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `;
  document.head.appendChild(style);

  document.body.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideIn 0.3s ease-out reverse';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Initialize: check if we're on a job page and notify background
function init(): void {
  const data = extractJobData();
  if (data) {
    // Notify background that we're on a job page
    chrome.runtime.sendMessage({
      type: 'JOB_PAGE_DETECTED',
      payload: { url: window.location.href, source: data.source },
    }).catch(() => {}); // Ignore errors if background not ready
  }
}

// Run on load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Also handle SPA navigation
let lastUrl = window.location.href;
new MutationObserver(() => {
  if (window.location.href !== lastUrl) {
    lastUrl = window.location.href;
    setTimeout(init, 500); // Wait for page to load
  }
}).observe(document, { subtree: true, childList: true });

export { extractJobData, extractors };