/* ==========================================================================
   Interview Reminder Sync
   --------------------------------------------------------------------------
   Auto-manages the reminders that back interview notifications. Every
   scheduled interview on a job gets up to two reminders:

     • "start"   — fires at the interview time
     • "advance" — fires `interviewReminderLeadMinutes` before the interview
                   (0 disables it)

   The reminders are reconciled (not appended) on every save, so rescheduling
   an interview re-times them and deleting an interview removes them.
   Reminders the user created by hand are never touched.
   ========================================================================== */

import type { InterviewEvent, Reminder } from "@shared/types";
import { reminderStorage } from "@shared/storage";
import { formatPickerDateTime, parseISODate } from "@shared/utils";

const START_MESSAGE_PREFIX = "Interview:";
const ADVANCE_MESSAGE_PREFIX = "Interview in ";

/** Markers on reminders this module owns. */
export function isManagedInterviewReminder(reminder: Reminder): boolean {
  return (
    reminder.type === "interview" &&
    typeof reminder.interviewId === "string" &&
    reminder.interviewId.length > 0
  );
}

/** Matches reminders auto-created by the legacy "auto-create reminders for
 *  newly added interviews" flow so they are adopted rather than duplicated.
 *  The date is deliberately not part of the match: legacy reminders were
 *  never re-timed on reschedule, so a stale date must still adopt (and get
 *  re-timed) instead of producing a duplicate plus a stale notification. */
function isLegacyAutoReminderFor(
  reminder: Reminder,
  interview: InterviewEvent,
): boolean {
  return (
    reminder.type === "interview" &&
    reminder.interviewId === undefined &&
    reminder.interviewAlert === undefined &&
    reminder.message === `${START_MESSAGE_PREFIX} ${interview.title}`
  );
}

/** Parse a "YYYY-MM-DDTHH:mm" local datetime; returns null when invalid. */
function parseDateTimeLocal(value: string | undefined): Date | null {
  return parseISODate(value) ?? null;
}

function formatDateTimeLocal(date: Date): string {
  return formatPickerDateTime(date);
}

/** Deep-ish comparison of two reminder lists (order-insensitive, keyed by id). */
function listsMatch(
  a: readonly Reminder[],
  b: readonly Reminder[],
): boolean {
  if (a.length !== b.length) return false;
  const byId = new Map(a.map((r) => [r.id, r]));
  if (byId.size !== new Set(b.map((r) => r.id)).size) return false;
  for (const reminder of b) {
    const match = byId.get(reminder.id);
    if (!match) return false;
    if (JSON.stringify(match) !== JSON.stringify(reminder)) return false;
  }
  return true;
}

/* ==========================================================================
   Pure reconcile (unit-tested)
   ========================================================================== */

export interface InterviewSyncResult {
  reminders: Reminder[];
  changed: boolean;
}

export interface InterviewSyncOptions {
  /** All stored reminders (every kind, every job). */
  reminders: readonly Reminder[];
  jobId: string;
  interviews: readonly InterviewEvent[];
  /** Minutes before the interview for the advance reminder. 0 disables it. */
  leadMinutes: number;
  /** Reference time for "already started" checks. */
  now: Date;
  /** Reminder id factory (injected so tests stay deterministic). */
  generateId: () => string;
}

export function computeInterviewReminderSync(
  options: InterviewSyncOptions,
): InterviewSyncResult {
  const { reminders, jobId, interviews, leadMinutes, now, generateId } = options;

  const sortedInterviews = interviews
    .filter(
      (interview) =>
        Boolean(interview.id && interview.title) &&
        parseDateTimeLocal(interview.date) !== null,
    )
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  // Everything is kept in place while we work; managed reminders of this job
  // that no longer match an interview are dropped again at the end.
  const result: Reminder[] = reminders.slice();
  const managedUsed = new Set<string>();

  for (const interview of sortedInterviews) {
    const startedAt = parseDateTimeLocal(interview.date)!;
    const alreadyStarted = startedAt.getTime() <= now.getTime();

    const desired: Array<{
      interviewAlert: "advance" | "start";
      date: string;
      message: string;
    }> = [
      {
        interviewAlert: "start",
        date: interview.date,
        message: `${START_MESSAGE_PREFIX} ${interview.title}`,
      },
    ];
    if (leadMinutes > 0) {
      desired.push({
        interviewAlert: "advance",
        date: formatDateTimeLocal(
          new Date(startedAt.getTime() - leadMinutes * 60 * 1000),
        ),
        message: `${ADVANCE_MESSAGE_PREFIX}${leadMinutes} min: ${interview.title}`,
      });
    }

    for (const entry of desired) {
      const existing = result.find(
        (candidate) =>
          candidate.interviewId === interview.id &&
          candidate.interviewAlert === entry.interviewAlert &&
          candidate.jobId === jobId &&
          isManagedInterviewReminder(candidate),
      );

      if (existing) {
        // Re-time / re-message an existing managed reminder in place.
        managedUsed.add(existing.id);
        result[result.indexOf(existing)] = {
          ...existing,
          date: entry.date,
          message: entry.message,
        };
        continue;
      }

      // Legacy reminders for interviews that already started are never
      // adopted: rewriting historical records on every save is a rollout
      // hazard, and the old reminder fires (or stays dismissed) as-is.
      const legacy = alreadyStarted
        ? undefined
        : reminders.find(
            (candidate) =>
              candidate.jobId === jobId &&
              !managedUsed.has(candidate.id) &&
              entry.interviewAlert === "start" &&
              isLegacyAutoReminderFor(candidate, interview),
          );

      if (legacy) {
        managedUsed.add(legacy.id);
        result[result.indexOf(legacy)] = {
          ...legacy,
          interviewId: interview.id,
          interviewAlert: entry.interviewAlert,
          date: entry.date,
          message: entry.message,
        };
        continue;
      }

      // Interviews whose start time has already passed get no new reminders.
      // An advance time that is past while the interview is still upcoming
      // keeps its past-dated reminder in place (visible and dismissable);
      // no alarm is armed for a past time, so nothing stale fires.
      if (alreadyStarted) continue;

      const created: Reminder = {
        id: generateId(),
        jobId,
        type: "interview",
        date: entry.date,
        message: entry.message,
        dismissed: false,
        interviewId: interview.id,
        interviewAlert: entry.interviewAlert,
      };
      result.push(created);
      managedUsed.add(created.id);
    }
  }

  const final = result.filter(
    (reminder) =>
      !(isManagedInterviewReminder(reminder) && reminder.jobId === jobId) ||
      managedUsed.has(reminder.id),
  );

  return {
    reminders: final,
    changed: !listsMatch(reminders, final),
  };
}

/* ==========================================================================
   Write serialization
   --------------------------------------------------------------------------
   chrome.storage has no transactions and every writer replaces the whole
   reminder list, so concurrent saves would clobber each other. Serializing
   read-modify-write cycles within a page keeps a sync from interleaving
   with manual reminder edits (and vice versa).
   ========================================================================== */

let reminderWriteQueue: Promise<unknown> = Promise.resolve();

/** Run a reminder-storage read-modify-write cycle exclusively in this page. */
export function queueReminderWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = reminderWriteQueue.then(task, task);
  reminderWriteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/* ==========================================================================
   Foreground alarm scheduling (shared by popup + options)
   ========================================================================== */

/** Minutes from now until `dateTime`; null when missing or invalid. */
function alarmMinutesUntil(dateTime: string | undefined): number | null {
  if (!dateTime) return null;
  const due = new Date(dateTime).getTime();
  if (Number.isNaN(due)) return null;
  return (due - Date.now()) / 1000 / 60;
}

/**
 * (Re-)arm the one-shot alarm for a reminder. Dismissed reminders and
 * reminders whose due time has already passed get their alarm cleared
 * instead of firing a stale notification.
 */
export async function scheduleReminderAlarm(
  reminder: Reminder,
): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.alarms) return;
  try {
    await chrome.alarms.clear(`reminder-${reminder.id}`);
    if (reminder.dismissed) return;
    const mins = alarmMinutesUntil(reminder.date);
    if (mins === null || mins <= 0) return;
    await chrome.alarms.create(`reminder-${reminder.id}`, {
      delayInMinutes: mins,
    });
  } catch (err) {
    console.error("[JobTracker] Failed to schedule reminder alarm:", err);
  }
}

/** Cancel any pending alarm for a reminder. */
export async function cancelReminderAlarm(reminderId: string): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.alarms) return;
  try {
    await chrome.alarms.clear(`reminder-${reminderId}`);
  } catch {
    // Ignore transient alarm errors
  }
}

/** Arm (or clear) the follow-up / interview-date alarms for a job. */
export async function scheduleJobAlarms(job: {
  id: string;
  followUpDate?: string;
  interviewDate?: string;
}): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.alarms) return;
  const arm = async (name: string, dateTime?: string) => {
    const mins = alarmMinutesUntil(dateTime);
    try {
      if (mins === null) {
        await chrome.alarms.clear(name);
      } else {
        await chrome.alarms.create(name, {
          delayInMinutes: mins <= 0 ? 0 : mins,
        });
      }
    } catch (err) {
      console.error(`[JobTracker] Failed to update ${name} alarm:`, err);
    }
  };
  await arm(`followup-${job.id}`, job.followUpDate);
  await arm(`interview-${job.id}`, job.interviewDate);
}

/** Clear alarms for dropped managed reminders and re-arm surviving ones. */
async function reconcileManagedAlarms(
  jobId: string,
  before: readonly Reminder[],
  after: readonly Reminder[],
): Promise<void> {
  const managedForJob = (reminder: Reminder): boolean =>
    isManagedInterviewReminder(reminder) && reminder.jobId === jobId;

  // Alarms for reminders that lost their slot (interview removed) must go.
  const finalIds = new Set(after.map((r) => r.id));
  for (const reminder of before) {
    if (managedForJob(reminder) && !finalIds.has(reminder.id)) {
      await cancelReminderAlarm(reminder.id);
    }
  }

  // Created or re-timed reminders get their alarm re-armed.
  for (const reminder of after) {
    if (managedForJob(reminder)) await scheduleReminderAlarm(reminder);
  }
}

export interface SyncInterviewRemindersOptions {
  jobId: string;
  interviews: readonly InterviewEvent[];
  leadMinutes: number;
  now?: Date;
  generateId?: () => string;
}

/**
 * Reconcile a job's interview reminders in chrome.storage and re-arm their
 * alarms. Writes only when something actually changed. Serialized against
 * other reminder writes in the same page.
 */
export async function syncInterviewReminders(
  options: SyncInterviewRemindersOptions,
): Promise<InterviewSyncResult | null> {
  return queueReminderWrite(async () => {
    const existing = await reminderStorage.getAll();
    const result = computeInterviewReminderSync({
      reminders: existing,
      jobId: options.jobId,
      interviews: options.interviews,
      leadMinutes: options.leadMinutes,
      now: options.now ?? new Date(),
      generateId: options.generateId ?? defaultGenerateId,
    });

    if (!result.changed) return null;

    await reminderStorage.replaceAll(result.reminders);
    await reconcileManagedAlarms(options.jobId, existing, result.reminders);

    return result;
  });
}

export interface InterviewBatchJob {
  jobId: string;
  interviews: readonly InterviewEvent[];
}

/** True when at least one interview has not started yet at `now`. */
export function hasUpcomingInterview(
  interviews: readonly InterviewEvent[] | undefined,
  now: Date,
): boolean {
  return (interviews || []).some((interview) => {
    const startedAt = parseDateTimeLocal(interview.date);
    return startedAt !== null && startedAt.getTime() > now.getTime();
  });
}

export interface SyncInterviewRemindersBatchOptions {
  jobs: readonly InterviewBatchJob[];
  leadMinutes: number;
  now?: Date;
  generateId?: () => string;
}

/**
 * Reconcile interview reminders for many jobs with a single storage read and
 * at most one write — used by the Options settings save, which re-times
 * every job's reminders when the lead time changes.
 */
export async function syncInterviewRemindersBatch(
  options: SyncInterviewRemindersBatchOptions,
): Promise<boolean> {
  return queueReminderWrite(async () => {
    const existing = await reminderStorage.getAll();
    const now = options.now ?? new Date();
    let reminders = existing;
    let changed = false;
    for (const job of options.jobs) {
      const result = computeInterviewReminderSync({
        reminders,
        jobId: job.jobId,
        interviews: job.interviews,
        leadMinutes: options.leadMinutes,
        now,
        generateId: options.generateId ?? defaultGenerateId,
      });
      if (result.changed) {
        changed = true;
        reminders = result.reminders;
      }
    }

    if (!changed) return false;

    await reminderStorage.replaceAll(reminders);
    for (const jobId of new Set(options.jobs.map((j) => j.jobId))) {
      await reconcileManagedAlarms(jobId, existing, reminders);
    }
    return true;
  });
}

const defaultGenerateId = (): string => {
  const random = Math.random().toString(36).slice(2, 10);
  return `rem-${Date.now()}-${random}`;
};