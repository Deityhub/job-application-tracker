import {
  describe,
  it,
  expect,
  beforeEach,
  vi,
} from 'vitest';
import {
  reminderStorage,
  clearAllData,
} from '@shared/storage';
import type { Reminder } from '@shared/types';

const baseReminder = (overrides: Partial<Reminder> = {}): Reminder => ({
  id: `rem-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  jobId: 'job-1',
  type: 'followup',
  date: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // tomorrow
  message: 'Follow up on application',
  dismissed: false,
  ...overrides,
});

beforeEach(async () => {
  await clearAllData();
  vi.restoreAllMocks();
});

describe('reminderStorage.createReminder', () => {
  it('creates a reminder with an auto-generated id', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: baseReminder().date,
      message: 'Follow up',
      dismissed: false,
    });

    expect(reminder.id).toBeDefined();
    expect(reminder.id.length).toBeGreaterThan(0);
    expect(reminder.jobId).toBe('job-1');
    expect(reminder.type).toBe('followup');
    expect(reminder.dismissed).toBe(false);
  });

  it('saves the reminder so it can be retrieved', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'interview',
      date: baseReminder().date,
      message: 'Interview reminder',
      dismissed: false,
    });

    const all = await reminderStorage.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(reminder.id);
  });
});

describe('reminderStorage.save (update existing)', () => {
  it('updates an existing reminder by id', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: baseReminder().date,
      message: 'Original message',
      dismissed: false,
    });

    const updated = { ...reminder, message: 'Updated message' };
    await reminderStorage.save(updated);

    const all = await reminderStorage.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].message).toBe('Updated message');
  });
});

describe('reminderStorage.dismiss', () => {
  it('marks a reminder as dismissed', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: baseReminder().date,
      message: 'Follow up',
      dismissed: false,
    });

    await reminderStorage.dismiss(reminder.id);

    const all = await reminderStorage.getAll();
    expect(all[0].dismissed).toBe(true);
  });

  it('does nothing for a non-existent reminder id', async () => {
    await reminderStorage.dismiss('non-existent-id');
    const all = await reminderStorage.getAll();
    expect(all).toHaveLength(0);
  });
});

describe('reminderStorage.delete', () => {
  it('removes a reminder by id', async () => {
    const r1 = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: baseReminder().date,
      message: 'First',
      dismissed: false,
    });
    const r2 = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: baseReminder().date,
      message: 'Second',
      dismissed: false,
    });

    await reminderStorage.delete(r1.id);

    const all = await reminderStorage.getAll();
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(r2.id);
  });
});

describe('reminderStorage.getPending', () => {
  it('returns only non-dismissed, due reminders', async () => {
    const past = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: new Date(Date.now() - 60 * 60 * 1000).toISOString(), // 1 hour ago
      message: 'Past due',
      dismissed: false,
    });
    const dismissedPast = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      message: 'Dismissed past',
      dismissed: true,
    });
    await reminderStorage.dismiss(dismissedPast.id);

    const pending = await reminderStorage.getPending();
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe(past.id);
  });

  it('returns empty array when no pending reminders', async () => {
    expect(await reminderStorage.getPending()).toEqual([]);
  });
});

describe('snooze logic', () => {
  it('snoozing 1 day adds 24 hours to the reminder date', async () => {
    const originalDate = new Date('2026-11-30T10:00:00').toISOString();
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: originalDate,
      message: 'Follow up',
      dismissed: false,
    });

    const snoozedDate = new Date(
      new Date(reminder.date).getTime() + 24 * 60 * 60 * 1000
    ).toISOString();

    const updated = { ...reminder, date: snoozedDate };
    await reminderStorage.save(updated);

    const all = await reminderStorage.getAll();
    expect(all[0].date).toBe(snoozedDate);
    expect(new Date(all[0].date).getTime()).toBe(
      new Date(originalDate).getTime() + 24 * 60 * 60 * 1000
    );
  });

  it('snoozing 3 days adds 72 hours to the reminder date', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: new Date('2026-11-30T10:00:00').toISOString(),
      message: 'Follow up',
      dismissed: false,
    });

    const snoozedDate = new Date(
      new Date(reminder.date).getTime() + 3 * 24 * 60 * 60 * 1000
    ).toISOString();

    await reminderStorage.save({ ...reminder, date: snoozedDate });

    const all = await reminderStorage.getAll();
    expect(new Date(all[0].date).getTime()).toBe(
      new Date('2026-11-30T10:00:00').getTime() + 3 * 24 * 60 * 60 * 1000
    );
  });

  it('snoozing 1 hour adds 60 minutes to the interview date', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'interview',
      date: new Date('2026-11-30T14:30:00').toISOString(),
      message: 'Interview reminder',
      dismissed: false,
    });

    const snoozedDate = new Date(
      new Date(reminder.date).getTime() + 60 * 60 * 1000
    ).toISOString();

    await reminderStorage.save({ ...reminder, date: snoozedDate });

    const all = await reminderStorage.getAll();
    expect(new Date(all[0].date).getTime()).toBe(
      new Date('2026-11-30T14:30:00').getTime() + 60 * 60 * 1000
    );
  });

  it('snoozing 3 hours adds 180 minutes to the interview date', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'interview',
      date: new Date('2026-11-30T14:30:00').toISOString(),
      message: 'Interview reminder',
      dismissed: false,
    });

    const snoozedDate = new Date(
      new Date(reminder.date).getTime() + 3 * 60 * 60 * 1000
    ).toISOString();

    await reminderStorage.save({ ...reminder, date: snoozedDate });

    const all = await reminderStorage.getAll();
    expect(new Date(all[0].date).getTime()).toBe(
      new Date('2026-11-30T14:30:00').getTime() + 3 * 60 * 60 * 1000
    );
  });
});

describe('reminder types', () => {
  it('supports followup type', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'followup',
      date: baseReminder().date,
      message: 'Follow up',
      dismissed: false,
    });
    expect(reminder.type).toBe('followup');
  });

  it('supports interview type', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: 'job-1',
      type: 'interview',
      date: baseReminder().date,
      message: 'Interview',
      dismissed: false,
    });
    expect(reminder.type).toBe('interview');
  });

  it('supports custom type', async () => {
    const reminder = await reminderStorage.createReminder({
      jobId: undefined,
      type: 'custom',
      date: baseReminder().date,
      message: 'Custom reminder',
      dismissed: false,
    });
    expect(reminder.type).toBe('custom');
    expect(reminder.jobId).toBeUndefined();
  });
});

describe('reminderStorage.getByJobId', () => {
  it('filters reminders by job id', async () => {
    await reminderStorage.createReminder({
      jobId: 'job-a',
      type: 'followup',
      date: baseReminder().date,
      message: 'For job A',
      dismissed: false,
    });
    await reminderStorage.createReminder({
      jobId: 'job-b',
      type: 'followup',
      date: baseReminder().date,
      message: 'For job B',
      dismissed: false,
    });
    await reminderStorage.createReminder({
      jobId: undefined,
      type: 'custom',
      date: baseReminder().date,
      message: 'General',
      dismissed: false,
    });

    const forJobA = await reminderStorage.getByJobId('job-a');
    expect(forJobA).toHaveLength(1);
    expect(forJobA[0].message).toBe('For job A');

    const forJobB = await reminderStorage.getByJobId('job-b');
    expect(forJobB).toHaveLength(1);
    expect(forJobB[0].message).toBe('For job B');

    const general = await reminderStorage.getByJobId('job-c');
    expect(general).toHaveLength(0);
  });
});
