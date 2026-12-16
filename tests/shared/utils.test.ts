import {
  describe,
  it,
  expect,
  vi,
} from 'vitest';
import {
  generateId,
  formatDate,
  getDaysUntil,
  isOverdue,
  isDueSoon,
  createJobDocument,
  createInterviewEvent,
  getJobInterviews,
  getNextInterview,
  createJobApplication,
  validateJobApplication,
  isValidUrl,
  isValidEmail,
  detectSourceFromUrl,
  extractDomain,
  createFollowUpReminder,
  applicationsToCsv,
  parseCsvToApplications,
  applicationsToJson,
  parseJsonToApplications,
  debounce,
  throttle,
  deepClone,
  groupBy,
  multiSort,
  searchJobs,
} from '@shared/utils';
import type {
  JobApplication,
  JobApplicationInput,
  JobStatus,
} from '@shared/types';

const baseInput: JobApplicationInput = {
  company: 'Acme Corp',
  position: 'Senior Engineer',
  location: 'Remote',
  url: 'https://example.com/job/123',
  source: 'linkedin',
  status: 'applied',
  appliedDate: '2026-01-10',
  notes: 'Great role',
  contactPerson: 'Jane Doe',
  contactEmail: 'jane@example.com',
  followUpDate: '2026-01-17',
  interviewDate: '2026-01-20T10:00:00',
};

describe('generateId', () => {
  it('returns a valid UUID v4', () => {
    const id = generateId();
    expect(typeof id).toBe('string');
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('returns unique ids', () => {
    expect(generateId()).not.toBe(generateId());
  });
});

describe('formatDate', () => {
  it('formats a date string', () => {
    expect(formatDate('2026-01-10')).toBe('Jan 10, 2026');
  });

  it('returns em dash for empty input', () => {
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
  });

  it('returns Invalid date for bad input', () => {
    expect(formatDate('not-a-date')).toBe('Invalid date');
  });
});

describe('isValidUrl', () => {
  it.each([
    ['https://example.com', true],
    ['http://localhost:3000', true],
    ['not-a-url', false],
    ['', false],
  ])('%s => %s', (input, expected) => {
    expect(isValidUrl(input)).toBe(expected);
  });
});

describe('isValidEmail', () => {
  it.each([
    ['jane@example.com', true],
    ['not-an-email', false],
    ['', false],
  ])('%s => %s', (input, expected) => {
    expect(isValidEmail(input)).toBe(expected);
  });
});

describe('detectSourceFromUrl', () => {
  it.each([
    ['https://www.linkedin.com/jobs/view/123', 'linkedin'],
    ['https://indeed.com/viewjob?jk=1', 'indeed'],
    ['https://www.glassdoor.com/Job/123', 'glassdoor'],
    ['https://wellfound.com/company/acme/jobs/1', 'wellfound'],
    ['https://lever.co/acme/123', 'lever'],
    ['https://greenhouse.io/acme/jobs/1', 'greenhouse'],
    ['https://myworkdayjobs.com/acme/1', 'workday'],
    ['https://example.com/page', 'company-site'],
  ])('%s => %s', (input, expected) => {
    expect(detectSourceFromUrl(input)).toBe(expected);
  });
});

describe('validateJobApplication', () => {
  it('returns valid for complete input', () => {
    const result = validateJobApplication({ company: 'Acme', position: 'Engineer' });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('requires company and position', () => {
    const result = validateJobApplication({});
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Company name is required');
    expect(result.errors).toContain('Position title is required');
  });

  it('rejects invalid URL and email', () => {
    const result = validateJobApplication({
      company: 'Acme',
      position: 'Engineer',
      url: 'not-a-url',
      contactEmail: 'not-email',
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Invalid URL format');
    expect(result.errors).toContain('Invalid email format');
  });
});

describe('createJobApplication', () => {
  it('creates a full job application from input', () => {
    const job = createJobApplication(baseInput);
    expect(job.company).toBe('Acme Corp');
    expect(job.position).toBe('Senior Engineer');
    expect(job.source).toBe('linkedin');
    expect(job.status).toBe('applied');
    expect(job.tags).toEqual([]);
    expect(job.metadata).toEqual({});
    expect(job.id).toMatch(/^[0-9a-f-]+$/);
  });

  it('trims and lowercases tags', () => {
    const job = createJobApplication({ ...baseInput, tags: ['  React  ', 'TS', ''] });
    expect(job.tags).toEqual(['react', 'ts']);
  });

  it('defaults wishlist status to no appliedDate when not provided', () => {
    const inputWithoutDate = { ...baseInput };
    delete inputWithoutDate.appliedDate;
    const job = createJobApplication({ ...inputWithoutDate, status: 'wishlist' });
    expect(job.appliedDate).toBeUndefined();
  });

  it('keeps an explicitly provided appliedDate even for wishlist', () => {
    const job = createJobApplication({ ...baseInput, status: 'wishlist' });
    expect(job.appliedDate).toBe('2026-01-10');
  });
});

describe('createFollowUpReminder', () => {
  it('creates a reminder with the followUpDate', () => {
    const reminder = createFollowUpReminder('job-1', '2026-01-20');
    expect(reminder.jobId).toBe('job-1');
    expect(reminder.type).toBe('followup');
    expect(reminder.date).toBe('2026-01-20');
    expect(reminder.dismissed).toBe(false);
  });
});

describe('getDaysUntil / isOverdue / isDueSoon', () => {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  it('getDaysUntil returns null for empty', () => {
    expect(getDaysUntil(undefined)).toBeNull();
  });

  it('isOverdue is true for past dates', () => {
    expect(isOverdue(yesterday)).toBe(true);
    expect(isOverdue(today)).toBe(false);
  });

  it('isDueSoon true within window', () => {
    expect(isDueSoon(tomorrow, 3)).toBe(true);
    expect(isDueSoon(today, 3)).toBe(true);
  });
});

describe('applicationsToJson / parseJsonToApplications', () => {
  it('round-trips applications', () => {
    const job = createJobApplication(baseInput) as JobApplication;
    const json = applicationsToJson([job]);
    const parsed = parseJsonToApplications(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].company).toBe('Acme Corp');
  });

  it('returns empty array for malformed JSON', () => {
    expect(parseJsonToApplications('not json')).toEqual([]);
    expect(parseJsonToApplications('{}')).toEqual([]);
  });
});

describe('applicationsToCsv / parseCsvToApplications', () => {
  it('round-trips a simple application', () => {
    const job = createJobApplication({ ...baseInput, interviews: undefined }) as JobApplication;
    const csv = applicationsToCsv([job]);
    const parsed = parseCsvToApplications(csv);
    expect(parsed.length).toBeGreaterThan(0);
    expect(parsed[0].company).toBe('Acme Corp');
    expect(parsed[0].position).toBe('Senior Engineer');
  });
});

describe('debounce', () => {
  it('delays invocation and only calls once per burst', async () => {
    const fn = vi.fn();
    const debounced = debounce(fn, 50);
    debounced();
    debounced();
    debounced();
    expect(fn).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 100));
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('throttle', () => {
  it('calls immediately then limits subsequent calls', async () => {
    const fn = vi.fn();
    const throttled = throttle(fn, 50);
    throttled();
    throttled();
    expect(fn).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 100));
    throttled();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe('deepClone', () => {
  it('clones nested objects without shared references', () => {
    const obj = { a: { b: [1, 2] } };
    const clone = deepClone(obj);
    clone.a.b.push(3);
    expect(obj.a.b).toEqual([1, 2]);
  });
});

describe('groupBy', () => {
  it('groups items by key', () => {
    const jobs = [
      { status: 'applied' as JobStatus },
      { status: 'applied' as JobStatus },
      { status: 'wishlist' as JobStatus },
    ];
    const grouped = groupBy(jobs, 'status');
    expect(grouped.applied).toHaveLength(2);
    expect(grouped.wishlist).toHaveLength(1);
  });
});

describe('multiSort', () => {
  it('sorts by multiple keys', () => {
    const items = [
      { company: 'B', date: '2026-01-02' },
      { company: 'A', date: '2026-01-01' },
      { company: 'A', date: '2026-01-03' },
    ];
    const sorted = multiSort(items, [
      { key: 'company', order: 'asc' },
      { key: 'date', order: 'asc' },
    ]);
    expect(sorted[0].company).toBe('A');
    expect(sorted[0].date).toBe('2026-01-01');
    expect(sorted[1].date).toBe('2026-01-03');
  });
});

describe('createJobDocument / createInterviewEvent', () => {
  it('creates a document with id and addedAt', () => {
    const doc = createJobDocument({ type: 'resume', label: 'Resume' });
    expect(doc.id).toMatch(/^[0-9a-f-]+$/);
    expect(doc.addedAt).toBeDefined();
  });

  it('creates an interview event', () => {
    const ev = createInterviewEvent({ title: 'Screen', date: '2026-01-20T10:00:00' });
    expect(ev.title).toBe('Screen');
    expect(ev.durationMinutes).toBe(45);
  });
});

describe('getJobInterviews / getNextInterview', () => {
  const job: JobApplication = createJobApplication({
    company: 'Acme',
    position: 'Engineer',
    interviewDate: '2026-02-01T09:00:00',
  }) as JobApplication;

  it('promotes legacy interviewDate to interview list', () => {
    const interviews = getJobInterviews(job);
    expect(interviews.length).toBe(1);
    expect(interviews[0].title).toBe('Scheduled Interview');
  });

  it('returns null when no interviews', () => {
    const empty = createJobApplication({ company: 'Acme', position: 'Engineer' }) as JobApplication;
    expect(getNextInterview(empty)).toBeNull();
  });
});

describe('extractDomain', () => {
  it('extracts domain without www', () => {
    expect(extractDomain('https://www.linkedin.com/jobs')).toBe('linkedin.com');
    expect(extractDomain('not-a-url')).toBe('not-a-url');
  });
});

describe('searchJobs', () => {
  const jobs: JobApplication[] = [
    {
      id: 'job-a',
      company: 'Scento',
      position: 'Staff Full-Stack Engineer',
      url: 'https://scento.example.com/roles/1',
      status: 'interviewing',
      updatedDate: '2026-05-01T09:00:00.000Z',
      tags: ['remote'],
    },
    {
      id: 'job-b',
      company: 'Northwind',
      position: 'Product Designer',
      location: 'Berlin',
      url: 'https://northwind.example.com/roles/2',
      status: 'wishlist',
      updatedDate: '2026-05-02T09:00:00.000Z',
      notes: 'referred by Ana',
    },
    {
      id: 'job-c',
      company: 'Acme',
      position: 'Support Lead',
      url: 'https://acme.example.com/roles/3',
      status: 'applied',
      updatedDate: '2026-05-03T09:00:00.000Z',
      snippet: 'must have Zendesk experience',
    },
  ];

  it('returns nothing for an empty query', () => {
    expect(searchJobs(jobs, '   ')).toHaveLength(0);
  });

  it('matches by company name', () => {
    expect(searchJobs(jobs, 'north').map((j) => j.id)).toEqual(['job-b']);
  });

  it('matches by role title', () => {
    expect(searchJobs(jobs, 'designer').map((j) => j.id)).toEqual(['job-b']);
  });

  it('matches by tag', () => {
    expect(searchJobs(jobs, 'REMOTE').map((j) => j.id)).toEqual(['job-a']);
  });

  it('matches by location', () => {
    expect(searchJobs(jobs, 'berlin').map((j) => j.id)).toEqual(['job-b']);
  });

  it('matches by notes', () => {
    expect(searchJobs(jobs, 'ana').map((j) => j.id)).toEqual(['job-b']);
  });

  it('matches by snippet text', () => {
    expect(searchJobs(jobs, 'zendesk').map((j) => j.id)).toEqual(['job-c']);
  });

  it('respects the result limit', () => {
    expect(searchJobs(jobs, 'e', 1)).toHaveLength(1);
  });
});
