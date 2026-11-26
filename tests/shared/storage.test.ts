import {
  describe,
  it,
  expect,
  beforeEach,
  vi,
} from 'vitest';
import {
  jobStorage,
  settingsStorage,
  reminderStorage,
  DEFAULT_SETTINGS,
  clearAllData,
  getStorageUsage,
} from '@shared/storage';
import { createJobApplication } from '@shared/utils';

const baseJobInput = {
  company: 'Acme Corp',
  position: 'Senior Engineer',
  location: 'Remote',
  source: 'linkedin' as const,
  status: 'applied' as const,
};

beforeEach(async () => {
  await clearAllData();
  vi.restoreAllMocks();
});

describe('jobStorage', () => {
  it('saves and retrieves applications', async () => {
    const job = createJobApplication(baseJobInput);
    await jobStorage.save(job);

    const all = await jobStorage.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].company).toBe('Acme Corp');
  });

  it('retrieves a single job by id', async () => {
    const job = createJobApplication(baseJobInput);
    await jobStorage.save(job);

    const found = await jobStorage.getById(job.id);
    expect(found?.id).toBe(job.id);
    expect(await jobStorage.getById('does-not-exist')).toBeNull();
  });

  it('updates an existing job on save', async () => {
    const job = createJobApplication(baseJobInput);
    await jobStorage.save(job);

    const updated = { ...job, notes: 'Updated note' };
    await jobStorage.save(updated);

    const all = await jobStorage.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].notes).toBe('Updated note');
  });

  it('deletes a job by id', async () => {
    const job = createJobApplication(baseJobInput);
    await jobStorage.save(job);

    await jobStorage.delete(job.id);
    const all = await jobStorage.getAll();
    expect(all).toHaveLength(0);
  });

  it('returns empty array when no jobs', async () => {
    expect(await jobStorage.getAll()).toEqual([]);
  });
});

describe('settingsStorage', () => {
  it('returns default settings when none stored', async () => {
    const settings = await settingsStorage.get();
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('merges partial settings with defaults', async () => {
    await settingsStorage.set({ theme: 'dark' });
    const settings = await settingsStorage.get();
    expect(settings.theme).toBe('dark');
    expect(settings.autoDetectEnabled).toBe(DEFAULT_SETTINGS.autoDetectEnabled);
  });

  it('resets to defaults', async () => {
    await settingsStorage.set({ theme: 'dark' });
    await settingsStorage.reset();
    const settings = await settingsStorage.get();
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });
});

describe('reminderStorage', () => {
  it('saves and retrieves reminders', async () => {
    const reminder = {
      id: 'rem-1',
      jobId: 'job-1',
      type: 'followup' as const,
      date: '2026-01-20',
      message: 'Follow up',
      dismissed: false,
    };
    await reminderStorage.save(reminder);

    const all = await reminderStorage.getAll();
    expect(all).toHaveLength(1);

    const byJob = await reminderStorage.getByJobId('job-1');
    expect(byJob).toHaveLength(1);
  });

  it('dismisses a reminder', async () => {
    const reminder = {
      id: 'rem-1',
      jobId: 'job-1',
      type: 'followup' as const,
      date: '2026-01-20',
      message: 'Follow up',
      dismissed: false,
    };
    await reminderStorage.save(reminder);
    await reminderStorage.dismiss('rem-1');

    const all = await reminderStorage.getAll();
    expect(all[0].dismissed).toBe(true);
  });

  it('gets pending (not dismissed, due) reminders', async () => {
    const past = {
      id: 'rem-past',
      jobId: 'job-1',
      type: 'followup' as const,
      date: '2020-01-01',
      message: 'Old',
      dismissed: false,
    };
    const dismissed = {
      id: 'rem-dismissed',
      jobId: 'job-1',
      type: 'followup' as const,
      date: '2020-01-01',
      message: 'Dismissed',
      dismissed: true,
    };
    await reminderStorage.save(past);
    await reminderStorage.save(dismissed);

    const pending = await reminderStorage.getPending();
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe('rem-past');
  });
});

describe('getStorageUsage', () => {
  it('returns used and quota bytes', async () => {
    const usage = await getStorageUsage();
    expect(typeof usage.used).toBe('number');
    expect(typeof usage.quota).toBe('number');
  });
});
