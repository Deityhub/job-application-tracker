import { describe, it, expect, beforeEach } from 'vitest';
import { clearAllData, reminderStorage } from '@shared/storage';
import type { InterviewEvent, Reminder } from '@shared/types';
import {
  computeInterviewReminderSync,
  syncInterviewReminders,
} from '@shared/reminders';

const NOW = new Date('2026-06-10T09:00:00'); // local construction

/** Local "YYYY-MM-DDTHH:mm" for a date N minutes after a reference. */
function toLocalDateTime(reference: Date, minutesAhead: number): string {
  const d = new Date(reference.getTime() + minutesAhead * 60 * 1000);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const futureAt = (minutesAhead: number): string =>
  toLocalDateTime(NOW, minutesAhead);

/** Dated relative to the real clock, for storage round-trip tests. */
const futureFromNow = (minutesAhead: number): string =>
  toLocalDateTime(new Date(), minutesAhead);

const interview = (
  overrides: Partial<InterviewEvent> & { id: string; title: string },
): InterviewEvent => ({
  date: futureAt(60 * 24),
  ...overrides,
});

/** Interview dated relative to the real clock, for storage round-trip tests. */
const upcomingInterview = (
  overrides: Partial<InterviewEvent> & { id: string; title: string },
): InterviewEvent => ({
  date: futureFromNow(60 * 24),
  ...overrides,
});

let idCounter = 0;
const fakeGenerateId = () => `rem-test-${++idCounter}`;

function sync(
  reminders: readonly Reminder[],
  interviews: readonly InterviewEvent[],
  leadMinutes = 30,
): Reminder[] {
  return computeInterviewReminderSync({
    reminders,
    jobId: 'job-1',
    interviews,
    leadMinutes,
    now: NOW,
    generateId: fakeGenerateId,
  }).reminders;
}

function findFor(
  reminders: readonly Reminder[],
  interviewId: string,
  interviewAlert: 'advance' | 'start',
): Reminder | undefined {
  return reminders.find(
    (r) =>
      r.interviewId === interviewId && r.interviewAlert === interviewAlert,
  );
}

beforeEach(async () => {
  idCounter = 0;
  await clearAllData();
});

describe('computeInterviewReminderSync', () => {
  it('creates a start-of-interview reminder and an advance reminder', () => {
    const list = sync([], [interview({ id: 'int-1', title: 'Tech screen' })], 30);

    const start = findFor(list, 'int-1', 'start')!;
    const advance = findFor(list, 'int-1', 'advance')!;
    expect(list).toHaveLength(2);
    expect(start.type).toBe('interview');
    expect(start.jobId).toBe('job-1');
    expect(start.message).toBe('Interview: Tech screen');
    expect(start.date).toBe(interview({ id: 'int-1', title: 'x' }).date);
    expect(advance.message).toBe('Interview in 30 min: Tech screen');
    // advance is 30 minutes before the interview
    expect(new Date(advance.date).getTime()).toBe(
      new Date(start.date).getTime() - 30 * 60 * 1000
    );
    expect(start.dismissed).toBe(false);
  });

  it('skips the advance reminder when leadMinutes is 0', () => {
    const list = sync(
      [],
      [interview({ id: 'int-1', title: 'Tech screen' })],
      0,
    );
    expect(list).toHaveLength(1);
    expect(findFor(list, 'int-1', 'start')).toBeDefined();
    expect(findFor(list, 'int-1', 'advance')).toBeUndefined();
  });

  it('reports no change when the list is already in sync', () => {
    const first = sync([], [interview({ id: 'int-1', title: 'Tech screen' })]);
    const result = computeInterviewReminderSync({
      reminders: first,
      jobId: 'job-1',
      interviews: [interview({ id: 'int-1', title: 'Tech screen' })],
      leadMinutes: 30,
      now: NOW,
      generateId: fakeGenerateId,
    });
    expect(result.changed).toBe(false);
    expect(result.reminders).toHaveLength(first.length);
  });

  it('re-times reminders when an interview is rescheduled', () => {
    const original = interview({ id: 'int-1', title: 'Tech screen' });
    const list = sync([], [original]);

    const rescheduled: InterviewEvent = {
      ...original,
      date: futureAt(60 * 48),
    };
    const updated = sync(list, [rescheduled]);

    const start = findFor(updated, 'int-1', 'start')!;
    expect(updated).toHaveLength(2);
    expect(start.date).toBe(rescheduled.date);
    expect(start.id).toBe(findFor(list, 'int-1', 'start')!.id);
    expect(findFor(updated, 'int-1', 'advance')!.date).toBe(
      futureAt(60 * 48 - 30)
    );
  });

  it('removes reminders when an interview is deleted', () => {
    const original = interview({ id: 'int-1', title: 'Tech screen' });
    const other = interview({ id: 'int-2', title: 'Final round' });
    const list = sync([], [original, other]);

    const updated = sync(list, [original]);
    expect(updated).toHaveLength(2);
    expect(updated.some((r) => r.interviewId === 'int-2')).toBe(false);
    expect(updated.some((r) => r.interviewId === 'int-1')).toBe(true);
  });

  it('adopts a legacy auto-created reminder instead of duplicating it', () => {
    const legacyDate = futureAt(60 * 24);
    const legacy: Reminder = {
      id: 'rem-legacy',
      jobId: 'job-1',
      type: 'interview',
      date: legacyDate,
      message: 'Interview: Tech screen',
      dismissed: false,
    };

    const list = sync(
      [legacy],
      [interview({ id: 'int-1', title: 'Tech screen', date: legacyDate })],
      30,
    );

    // only the adopted reminder plus its new advance reminder
    expect(list).toHaveLength(2);
    const adopted = findFor(list, 'int-1', 'start')!;
    expect(adopted.id).toBe('rem-legacy');
    expect(adopted.interviewId).toBe('int-1');
    expect(findFor(list, 'int-1', 'advance')).toBeDefined();
  });

  it('keeps dismissed state when re-timing an existing reminder', () => {
    const first = sync([], [interview({ id: 'int-1', title: 'Tech screen' })]);
    const dismissedList = first.map((r) => ({ ...r, dismissed: true }));

    const updated = sync(
      dismissedList,
      [interview({ id: 'int-1', title: 'Tech screen', date: futureAt(60 * 48) })],
    );

    expect(updated.every((r) => r.dismissed)).toBe(true);
  });

  it('creates no new reminders for interviews already started', () => {
    const past = interview({ id: 'int-1', title: 'Old screen' });
    past.date = futureAt(-120);

    const list = sync([], [past]);
    expect(list).toHaveLength(0);
  });

  it('keeps a managed reminder even when the advance time has passed but the interview is imminent', () => {
    const imminent = interview({ id: 'int-1', title: 'Screen' });
    imminent.date = futureAt(2); // 2 minutes out

    const list = sync([], [imminent], 30);

    const advance = findFor(list, 'int-1', 'advance')!;
    expect(advance).toBeDefined();
    expect(new Date(advance.date).getTime()).toBeLessThanOrEqual(NOW.getTime());
    expect(advance.dismissed).toBe(false);
  });

  it('leaves unrelated reminders untouched', () => {
    const manual: Reminder = {
      id: 'rem-manual',
      jobId: 'job-1',
      type: 'custom',
      date: futureAt(120),
      message: 'Send thank-you note',
      dismissed: false,
    };
    const otherJob: Reminder = {
      id: 'rem-other-job',
      jobId: 'job-2',
      type: 'interview',
      date: futureAt(120),
      message: 'Interview: Other job',
      dismissed: false,
      interviewId: 'int-99',
      interviewAlert: 'start',
    };
    const manualInterview: Reminder = {
      id: 'rem-manual-interview',
      jobId: 'job-1',
      type: 'interview',
      date: futureAt(120),
      message: 'Prep questions about the team',
      dismissed: false,
    };

    const list = sync(
      [manual, otherJob, manualInterview],
      [interview({ id: 'int-1', title: 'Tech screen' })],
    );

    expect(list).toHaveLength(5);
    expect(list.filter((r) => r.id === 'rem-manual')).toHaveLength(1);
    expect(list.filter((r) => r.id === 'rem-other-job')).toHaveLength(1);
    // the manually typed interview reminder is not auto-managed: untouched
    const kept = list.find((r) => r.id === 'rem-manual-interview')!;
    expect(kept.interviewId).toBeUndefined();
    expect(kept.interviewAlert).toBeUndefined();
  });

  it('ignores invalid interview entries', () => {
    const broken: InterviewEvent = {
      id: 'int-bad',
      title: 'No date',
      date: 'not-a-date',
    };
    const list = sync([], [broken]);
    expect(list).toHaveLength(0);
  });
});

describe('syncInterviewReminders (storage round-trip)', () => {
  it('persists the advance and start reminders for a job', async () => {
    const result = await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [upcomingInterview({ id: 'int-1', title: 'Tech screen' })],
      leadMinutes: 30,
      generateId: fakeGenerateId,
    });

    expect(result).not.toBeNull();
    const stored = await reminderStorage.getAll();
    expect(stored).toHaveLength(2);
    expect(findFor(stored, 'int-1', 'start')).toBeDefined();
    expect(findFor(stored, 'int-1', 'advance')).toBeDefined();
  });

  it('removes managed reminders for deleted interviews on re-sync', async () => {
    const first = upcomingInterview({ id: 'int-1', title: 'Tech screen' });
    const second = upcomingInterview({ id: 'int-2', title: 'Final round' });
    await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [first, second],
      leadMinutes: 30,
      generateId: fakeGenerateId,
    });
    expect(await reminderStorage.getAll()).toHaveLength(4);

    await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [first],
      leadMinutes: 30,
      generateId: fakeGenerateId,
    });

    const stored = await reminderStorage.getAll();
    expect(stored).toHaveLength(2);
    expect(stored.some((r) => r.interviewId === 'int-2')).toBe(false);
  });

  it('does not rewrite storage when nothing changed', async () => {
    await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [upcomingInterview({ id: 'int-1', title: 'Tech screen' })],
      leadMinutes: 30,
      generateId: fakeGenerateId,
    });
    const before = await reminderStorage.getAll();

    const result = await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [upcomingInterview({ id: 'int-1', title: 'Tech screen' })],
      leadMinutes: 30,
      generateId: fakeGenerateId,
    });

    expect(result).toBeNull();
    expect(await reminderStorage.getAll()).toEqual(before);
  });

  it('drops the advance reminders when the lead time changes to 0', async () => {
    await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [upcomingInterview({ id: 'int-1', title: 'Tech screen' })],
      leadMinutes: 30,
      generateId: fakeGenerateId,
    });

    const result = await syncInterviewReminders({
      jobId: 'job-1',
      interviews: [upcomingInterview({ id: 'int-1', title: 'Tech screen' })],
      leadMinutes: 0,
      generateId: fakeGenerateId,
    });

    expect(result).not.toBeNull();
    const stored = await reminderStorage.getAll();
    expect(stored).toHaveLength(1);
    expect(stored[0].interviewAlert).toBe('start');
  });
});