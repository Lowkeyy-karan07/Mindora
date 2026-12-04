import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { getDb } from './connection';
import { DEMO_USER_ID } from './schema';
import { getActivityById } from '../catalog';
import {
  Activity,
  ActivityType,
  Checkin,
  DashboardData,
  DistressPairMeasurement,
  Feedback,
  FeedbackObservation,
  JournalEntry,
  LatestActivityFeedback,
  Mood,
  ParkedThought,
  ParkedThoughtStatus,
  PendingFollowup,
  PlaybookSummary,
  PracticeIntensity,
  PrepareEvent,
  PrepareEventPostFeedback,
  PrepareEventType,
  Rating,
  RehearsalTurnFeedback,
  ReminderItem,
  ReminderKind,
  ReminderStatus,
  CopingCard,
  Session,
  Theme,
  TimeOfDayContext,
  User,
  UserPlaybookPreferences,
} from '@/types';
import {
  buildObservedPatterns,
  deriveTimeOfDayContext,
} from '../playbook/learning';
import { detectThemes } from '../recommender/themes';

// Raw SQLite row interfaces
interface CheckinRow {
  id: string;
  user_id: string;
  mood: string;
  note: string | null;
  created_at: string;
}

interface SessionRow {
  id: string;
  user_id: string;
  checkin_id: string | null;
  activity_id: string;
  started_at: string;
  completed_at: string | null;
  completed: number;
}

interface FeedbackRow {
  id: string;
  user_id: string;
  session_id: string;
  rating: string;
  mood?: string | null;
  distress_before?: number | null;
  distress_after?: number | null;
  uncomfortable?: number | null;
  stopped_early?: number | null;
  helped_concern?: string | null;
  theme?: string | null;
  time_context?: string | null;
  delayed_rating?: string | null;
  delayed_at?: string | null;
  created_at: string;
}

interface UserPreferencesRow {
  user_id: string;
  saved_activity_ids: string;
  disliked_activity_ids: string;
  excluded_activity_ids: string;
  excluded_types: string;
  preferred_duration: number | null;
  preferred_guidance_length: string | null;
  followup_delay_minutes: number;
  followup_opt_in: number;
  sleep_start_hour?: number | null;
  sleep_end_hour?: number | null;
  night_auto_suggest?: number | null;
  reminders_enabled?: number | null;
  morning_brief_hour?: number | null;
  event_reminder_minutes_before?: number | null;
  browser_notifications_enabled?: number | null;
  learning_reset_at: string | null;
  updated_at: string;
}

interface ReminderRow {
  id: string;
  user_id: string;
  kind: string;
  reference_id: string | null;
  title: string;
  action_href: string;
  due_at: string;
  status: string;
  postponed_count: number;
  created_at: string;
  updated_at: string;
}

interface ParkedThoughtRow {
  id: string;
  user_id: string;
  raw_concern: string;
  approved_summary: string;
  saved_context: string | null;
  next_step: string | null;
  status: string;
  sleep_window_used: number;
  created_at: string;
  updated_at: string;
}

interface PrepareEventRow {
  id: string;
  user_id: string;
  title: string;
  event_type: string;
  event_datetime: string | null;
  main_concern: string;
  preparation_goal: string;
  practice_intensity: string;
  max_turns: number;
  turns_completed: number;
  turns_json: string;
  coping_card_json: string | null;
  post_feedback_json: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

interface PendingFollowupRow {
  id: string;
  user_id: string;
  session_id: string;
  activity_id: string;
  due_at: string;
  dismissed: number;
  answered_at: string | null;
  created_at: string;
}

interface JournalRow {
  id: string;
  user_id: string;
  session_id: string;
  prompt: string;
  text: string;
  created_at: string;
}

interface UserRow {
  id: string;
  created_at: string;
}

function mapCheckin(row: CheckinRow): Checkin {
  return {
    id: row.id,
    user_id: row.user_id,
    mood: row.mood as Mood,
    note: row.note,
    created_at: row.created_at,
  };
}

function mapSession(row: SessionRow): Session {
  return {
    id: row.id,
    user_id: row.user_id,
    checkin_id: row.checkin_id,
    activity_id: row.activity_id,
    started_at: row.started_at,
    completed_at: row.completed_at,
    completed: Boolean(row.completed),
  };
}

function mapFeedback(row: FeedbackRow): Feedback {
  return {
    id: row.id,
    user_id: row.user_id,
    session_id: row.session_id,
    rating: row.rating as Rating,
    mood: (row.mood as Mood | null) ?? null,
    distress_before: row.distress_before ?? null,
    distress_after: row.distress_after ?? null,
    uncomfortable: Boolean(row.uncomfortable),
    stopped_early: Boolean(row.stopped_early),
    helped_concern: row.helped_concern ?? null,
    theme: (row.theme as Theme | null) ?? null,
    time_context: (row.time_context as TimeOfDayContext | null) ?? null,
    delayed_rating: (row.delayed_rating as Rating | null) ?? null,
    delayed_at: row.delayed_at ?? null,
    created_at: row.created_at,
  };
}

function safeJsonArray<T extends string>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is T => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function mapUserPreferences(row: UserPreferencesRow): UserPlaybookPreferences {
  return {
    user_id: row.user_id,
    saved_activity_ids: safeJsonArray<string>(row.saved_activity_ids),
    disliked_activity_ids: safeJsonArray<string>(row.disliked_activity_ids),
    excluded_activity_ids: safeJsonArray<string>(row.excluded_activity_ids),
    excluded_types: safeJsonArray<ActivityType>(row.excluded_types),
    preferred_duration: row.preferred_duration ?? null,
    preferred_guidance_length:
      row.preferred_guidance_length === 'short' ||
      row.preferred_guidance_length === 'standard' ||
      row.preferred_guidance_length === 'detailed'
        ? row.preferred_guidance_length
        : null,
    followup_delay_minutes: row.followup_delay_minutes === 20 ? 20 : 15,
    followup_opt_in: Boolean(row.followup_opt_in),
    sleep_start_hour: row.sleep_start_hour ?? null,
    sleep_end_hour: row.sleep_end_hour ?? null,
    night_auto_suggest: Boolean(row.night_auto_suggest),
    reminders_enabled: row.reminders_enabled === undefined || row.reminders_enabled === null ? true : Boolean(row.reminders_enabled),
    morning_brief_hour:
      typeof row.morning_brief_hour === 'number' ? row.morning_brief_hour : 8,
    event_reminder_minutes_before:
      typeof row.event_reminder_minutes_before === 'number' ? row.event_reminder_minutes_before : 60,
    browser_notifications_enabled: Boolean(row.browser_notifications_enabled),
    learning_reset_at: row.learning_reset_at ?? null,
    updated_at: row.updated_at,
  };
}

function mapReminder(row: ReminderRow): ReminderItem {
  const validKinds: ReminderKind[] = [
    'exercise_followup',
    'upcoming_event',
    'morning_brief',
    'post_event_reflection',
  ];
  const kind: ReminderKind = validKinds.includes(row.kind as ReminderKind)
    ? (row.kind as ReminderKind)
    : 'exercise_followup';
  const status: ReminderStatus =
    row.status === 'dismissed' || row.status === 'completed' ? row.status : 'pending';
  const dueMs = new Date(row.due_at).getTime();

  return {
    id: row.id,
    user_id: row.user_id,
    kind,
    reference_id: row.reference_id,
    title: row.title,
    action_href: row.action_href,
    due_at: row.due_at,
    is_due: status === 'pending' && !Number.isNaN(dueMs) && Date.now() >= dueMs,
    status,
    postponed_count: row.postponed_count || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapParkedThought(row: ParkedThoughtRow): ParkedThought {
  const validStatuses: ParkedThoughtStatus[] = ['parked', 'revisited', 'deferred', 'resolved'];
  const status: ParkedThoughtStatus = validStatuses.includes(row.status as ParkedThoughtStatus)
    ? (row.status as ParkedThoughtStatus)
    : 'parked';
  return {
    id: row.id,
    user_id: row.user_id,
    raw_concern: row.raw_concern,
    approved_summary: row.approved_summary,
    saved_context: row.saved_context,
    next_step: row.next_step,
    status,
    sleep_window_used: Boolean(row.sleep_window_used),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapJournal(row: JournalRow): JournalEntry {
  return {
    id: row.id,
    user_id: row.user_id,
    session_id: row.session_id,
    prompt: row.prompt,
    text: row.text,
    created_at: row.created_at,
  };
}

/**
 * 1. createCheckin
 */
export function createCheckin(
  data: {
    userId?: string;
    mood: Mood;
    note?: string | null;
    id?: string;
    createdAt?: string;
  },
  dbInstance?: Database.Database
): Checkin {
  const db = dbInstance || getDb();
  const id = data.id || crypto.randomUUID();
  const userId = data.userId || DEMO_USER_ID;
  const createdAt = data.createdAt || new Date().toISOString();
  const note = data.note ? data.note.trim().slice(0, 300) : null;

  // Ensure user exists (mark is_demo ONLY for synthetic demo-user)
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    userId,
    userId === DEMO_USER_ID ? 1 : 0,
    new Date().toISOString()
  );

  const stmt = db.prepare(`
    INSERT INTO checkins (id, user_id, mood, note, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  stmt.run(id, userId, data.mood, note, createdAt);

  return {
    id,
    user_id: userId,
    mood: data.mood,
    note,
    created_at: createdAt,
  };
}

/**
 * 2. createSession
 */
export function createSession(
  data: {
    userId?: string;
    checkinId?: string | null;
    activityId: string;
    id?: string;
    startedAt?: string;
  },
  dbInstance?: Database.Database
): Session {
  const db = dbInstance || getDb();
  const id = data.id || crypto.randomUUID();
  const userId = data.userId || DEMO_USER_ID;
  const startedAt = data.startedAt || new Date().toISOString();
  const checkinId = data.checkinId || null;

  // Verify checkin ownership if linking session to an existing checkin
  if (checkinId) {
    const ownedCheckin = db
      .prepare(`SELECT id FROM checkins WHERE id = ? AND user_id = ?`)
      .get(checkinId, userId) as { id: string } | undefined;
    if (!ownedCheckin) {
      throw new Error(`Check-in ${checkinId} not found for user ${userId}`);
    }
  }

  // Ensure user exists (mark is_demo ONLY for synthetic demo-user)
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    userId,
    userId === DEMO_USER_ID ? 1 : 0,
    new Date().toISOString()
  );

  const stmt = db.prepare(`
    INSERT INTO sessions (id, user_id, checkin_id, activity_id, started_at, completed_at, completed)
    VALUES (?, ?, ?, ?, ?, NULL, 0)
  `);

  stmt.run(id, userId, checkinId, data.activityId, startedAt);

  return {
    id,
    user_id: userId,
    checkin_id: checkinId,
    activity_id: data.activityId,
    started_at: startedAt,
    completed_at: null,
    completed: false,
  };
}

/**
 * 3. completeSession
 */
export function completeSession(
  sessionId: string,
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): Session {
  const db = dbInstance || getDb();
  const completedAt = new Date().toISOString();

  const updateStmt = db.prepare(`
    UPDATE sessions
    SET completed = 1, completed_at = ?
    WHERE id = ? AND user_id = ?
  `);

  const result = updateStmt.run(completedAt, sessionId, userId);
  if (result.changes === 0) {
    throw new Error(`Session ${sessionId} not found for user ${userId}`);
  }

  const sessionRow = db
    .prepare(`SELECT * FROM sessions WHERE id = ? AND user_id = ?`)
    .get(sessionId, userId) as SessionRow | undefined;

  if (!sessionRow) {
    throw new Error(`Session ${sessionId} not found`);
  }

  return mapSession(sessionRow);
}

/**
 * 4. saveFeedback
 * Prevents duplicate immediate feedback submissions for the same (sessionId, userId).
 * Supports optional distress scores, discomfort/stopped-early flags, concern tags, and delayed follow-ups.
 */
export function saveFeedback(
  data: {
    userId?: string;
    sessionId: string;
    rating: Rating;
    mood?: Mood;
    distressBefore?: number | null;
    distressAfter?: number | null;
    uncomfortable?: boolean;
    stoppedEarly?: boolean;
    helpedConcern?: string | null;
    theme?: Theme | null;
    timeContext?: TimeOfDayContext | null;
    isDelayed?: boolean;
    id?: string;
    createdAt?: string;
  },
  dbInstance?: Database.Database
): Feedback & { duplicate?: boolean } {
  const db = dbInstance || getDb();
  const id = data.id || crypto.randomUUID();
  const userId = data.userId || DEMO_USER_ID;
  const createdAt = data.createdAt || new Date().toISOString();

  // Verify session ownership and derive mood + primary theme strictly within userId scope
  const ownedSession = db
    .prepare(
      `SELECT s.id, s.activity_id, c.mood, c.note
       FROM sessions s
       LEFT JOIN checkins c ON s.checkin_id = c.id AND c.user_id = s.user_id
       WHERE s.id = ? AND s.user_id = ?`
    )
    .get(data.sessionId, userId) as
    | { id: string; activity_id: string; mood?: string | null; note?: string | null }
    | undefined;

  if (!ownedSession) {
    throw new Error(`Session ${data.sessionId} not found for user ${userId}`);
  }

  // Check if feedback already recorded for this session (prevent duplicate inflation)
  const existingRow = db
    .prepare(`SELECT * FROM feedback WHERE session_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(data.sessionId, userId) as FeedbackRow | undefined;

  if (existingRow) {
    if (data.isDelayed && !existingRow.delayed_rating) {
      db.prepare(
        `UPDATE feedback SET delayed_rating = ?, delayed_at = ? WHERE id = ? AND user_id = ?`
      ).run(data.rating, createdAt, existingRow.id, userId);
      db.prepare(
        `UPDATE pending_followups SET answered_at = ? WHERE session_id = ? AND user_id = ? AND answered_at IS NULL`
      ).run(createdAt, data.sessionId, userId);

      const updatedRow = db
        .prepare(`SELECT * FROM feedback WHERE id = ?`)
        .get(existingRow.id) as FeedbackRow;
      return { ...mapFeedback(updatedRow), duplicate: false };
    }

    return { ...mapFeedback(existingRow), duplicate: true };
  }

  const checkinMood: Mood | undefined = data.mood || (ownedSession.mood as Mood | undefined);
  const detectedThemes = ownedSession.note ? detectThemes(ownedSession.note).filter((t) => t !== 'general') : [];
  const derivedTheme: Theme | null = data.theme ?? (detectedThemes[0] || null);
  const derivedTime: TimeOfDayContext = data.timeContext || deriveTimeOfDayContext(createdAt);

  // Ensure user exists (mark is_demo ONLY for synthetic demo-user)
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    userId,
    userId === DEMO_USER_ID ? 1 : 0,
    new Date().toISOString()
  );

  const distressBefore =
    typeof data.distressBefore === 'number'
      ? Math.max(0, Math.min(10, Math.round(data.distressBefore)))
      : null;
  const distressAfter =
    typeof data.distressAfter === 'number'
      ? Math.max(0, Math.min(10, Math.round(data.distressAfter)))
      : null;

  const stmt = db.prepare(`
    INSERT INTO feedback (
      id, user_id, session_id, rating, mood,
      distress_before, distress_after, uncomfortable, stopped_early,
      helped_concern, theme, time_context,
      delayed_rating, delayed_at, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    id,
    userId,
    data.sessionId,
    data.rating,
    checkinMood || null,
    distressBefore,
    distressAfter,
    data.uncomfortable ? 1 : 0,
    data.stoppedEarly ? 1 : 0,
    data.helpedConcern ? data.helpedConcern.slice(0, 120) : null,
    derivedTheme,
    derivedTime,
    data.isDelayed ? data.rating : null,
    data.isDelayed ? createdAt : null,
    createdAt
  );

  // If user marked uncomfortable, add to disliked_activity_ids automatically (user can still edit in Playbook)
  if (data.uncomfortable) {
    const prefs = getUserPreferences(userId, db);
    if (!prefs.disliked_activity_ids.includes(ownedSession.activity_id)) {
      updateUserPreferences(
        userId,
        { disliked_activity_ids: [...prefs.disliked_activity_ids, ownedSession.activity_id] },
        db
      );
    }
  }

  const inserted = db
    .prepare(`SELECT * FROM feedback WHERE id = ?`)
    .get(id) as FeedbackRow;

  return mapFeedback(inserted);
}

/**
 * 5. saveJournalEntry
 */
export function saveJournalEntry(
  data: {
    userId?: string;
    sessionId: string;
    prompt: string;
    text: string;
    id?: string;
    createdAt?: string;
  },
  dbInstance?: Database.Database
): JournalEntry {
  const db = dbInstance || getDb();
  const id = data.id || crypto.randomUUID();
  const userId = data.userId || DEMO_USER_ID;
  const createdAt = data.createdAt || new Date().toISOString();

  // Verify session ownership before persisting journal entry
  const ownedSession = db
    .prepare(`SELECT id FROM sessions WHERE id = ? AND user_id = ?`)
    .get(data.sessionId, userId) as { id: string } | undefined;

  if (!ownedSession) {
    throw new Error(`Session ${data.sessionId} not found for user ${userId}`);
  }

  // Ensure user exists (mark is_demo ONLY for synthetic demo-user)
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    userId,
    userId === DEMO_USER_ID ? 1 : 0,
    new Date().toISOString()
  );

  const stmt = db.prepare(`
    INSERT INTO journal_entries (id, user_id, session_id, prompt, text, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  stmt.run(id, userId, data.sessionId, data.prompt, data.text, createdAt);

  return {
    id,
    user_id: userId,
    session_id: data.sessionId,
    prompt: data.prompt,
    text: data.text,
    created_at: createdAt,
  };
}

/**
 * 6. getRecentCheckins
 */
export function getRecentCheckins(
  userId: string = DEMO_USER_ID,
  limit: number = 10,
  dbInstance?: Database.Database
): Checkin[] {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(
      `SELECT * FROM checkins WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(userId, limit) as CheckinRow[];

  return rows.map(mapCheckin);
}

/**
 * 6b. getCheckinById
 */
export function getCheckinById(
  checkinId: string,
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): Checkin | null {
  const db = dbInstance || getDb();
  const row = db
    .prepare(`SELECT * FROM checkins WHERE id = ? AND user_id = ?`)
    .get(checkinId, userId) as CheckinRow | undefined;

  return row ? mapCheckin(row) : null;
}

/**
 * 6c. getSessionById
 */
export function getSessionById(
  sessionId: string,
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): Session | null {
  const db = dbInstance || getDb();
  const row = db
    .prepare(`SELECT * FROM sessions WHERE id = ? AND user_id = ?`)
    .get(sessionId, userId) as SessionRow | undefined;

  return row ? mapSession(row) : null;
}

/**
 * 7. getRecentSessions
 */
export function getRecentSessions(
  userId: string = DEMO_USER_ID,
  limit: number = 10,
  dbInstance?: Database.Database
): (Session & {
  activity?: Activity;
  feedback?: Feedback;
  journalEntry?: JournalEntry;
})[] {
  const db = dbInstance || getDb();
  const sessionRows = db
    .prepare(
      `SELECT * FROM sessions WHERE user_id = ? ORDER BY started_at DESC LIMIT ?`
    )
    .all(userId, limit) as SessionRow[];

  return sessionRows.map((sRow) => {
    const session = mapSession(sRow);
    const activity = getActivityById(session.activity_id);

    const feedbackRow = db
      .prepare(`SELECT * FROM feedback WHERE session_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(session.id, userId) as FeedbackRow | undefined;

    const journalRow = db
      .prepare(`SELECT * FROM journal_entries WHERE session_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1`)
      .get(session.id, userId) as JournalRow | undefined;

    return {
      ...session,
      activity,
      feedback: feedbackRow ? mapFeedback(feedbackRow) : undefined,
      journalEntry: journalRow ? mapJournal(journalRow) : undefined,
    };
  });
}

/**
 * 8. getLatestFeedbackPerActivity
 * Returns the most recent feedback per activity for scoring
 */
export function getLatestFeedbackPerActivity(
  userId: string = DEMO_USER_ID,
  currentMoodOrDb?: Mood | Database.Database | null,
  dbInstance?: Database.Database
): LatestActivityFeedback[] {
  let currentMood: Mood | undefined = undefined;
  let db: Database.Database;

  if (currentMoodOrDb && typeof (currentMoodOrDb as unknown as { prepare?: unknown }).prepare === 'function') {
    db = currentMoodOrDb as unknown as Database.Database;
    currentMood = undefined;
  } else {
    currentMood = (currentMoodOrDb as Mood) || undefined;
    db = dbInstance || getDb();
  }

  const prefs = getUserPreferences(userId, db);
  const cutoffIso = prefs.learning_reset_at || null;

  // Join feedback with sessions to obtain the activity_id for each feedback, and join checkins for mood
  const rows = db
    .prepare(
      `
      SELECT f.id, f.session_id, f.rating, f.delayed_rating, f.uncomfortable, f.created_at, s.activity_id, COALESCE(f.mood, c.mood) as mood
      FROM feedback f
      INNER JOIN sessions s ON f.session_id = s.id
      LEFT JOIN checkins c ON s.checkin_id = c.id
      WHERE f.user_id = ?
        AND (? IS NULL OR f.created_at >= ?)
      ORDER BY f.created_at DESC, f.rowid DESC
    `
    )
    .all(userId, cutoffIso, cutoffIso) as {
    id: string;
    session_id: string;
    rating: string;
    delayed_rating?: string | null;
    uncomfortable?: number;
    created_at: string;
    activity_id: string;
    mood: string | null;
  }[];

  // Group by activity_id
  const byActivity = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!byActivity.has(row.activity_id)) {
      byActivity.set(row.activity_id, []);
    }
    byActivity.get(row.activity_id)!.push(row);
  }

  const latest: LatestActivityFeedback[] = [];

  for (const [activityId, actRows] of byActivity.entries()) {
    if (currentMood) {
      // Prefer feedback given under the same mood
      const sameMoodRow = actRows.find((r) => r.mood === currentMood);
      if (sameMoodRow) {
        latest.push({
          activity_id: activityId,
          rating: sameMoodRow.rating as Rating,
          mood: sameMoodRow.mood as Mood,
          weight: 1.0,
          created_at: sameMoodRow.created_at,
          session_id: sameMoodRow.session_id,
        });
        continue;
      }

      // If no feedback under currentMood, take the most recent feedback at half weight (0.5)
      const diffMoodRow = actRows[0];
      latest.push({
        activity_id: activityId,
        rating: diffMoodRow.rating as Rating,
        mood: diffMoodRow.mood as Mood,
        weight: 0.5,
        created_at: diffMoodRow.created_at,
        session_id: diffMoodRow.session_id,
      });
    } else {
      const recentRow = actRows[0];
      latest.push({
        activity_id: activityId,
        rating: recentRow.rating as Rating,
        mood: recentRow.mood as Mood,
        weight: 1.0,
        created_at: recentRow.created_at,
        session_id: recentRow.session_id,
      });
    }
  }

  return latest;
}

/**
 * Helper: get completed activity IDs in the last 24 hours (for penalty calculation)
 */
export function getCompletedActivityIdsInLast24Hours(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): Set<string> {
  const db = dbInstance || getDb();
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const rows = db
    .prepare(
      `
      SELECT DISTINCT activity_id
      FROM sessions
      WHERE user_id = ? AND completed = 1 AND completed_at >= ?
    `
    )
    .all(userId, twentyFourHoursAgo) as { activity_id: string }[];

  return new Set(rows.map((r) => r.activity_id));
}

/**
 * Helper: get total completed counts per activity_id for the user (no personal text)
 */
export function getActivityCompletionCounts(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): Record<string, number> {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(
      `
      SELECT activity_id, COUNT(*) as count
      FROM sessions
      WHERE user_id = ? AND completed = 1
      GROUP BY activity_id
    `
    )
    .all(userId) as { activity_id: string; count: number }[];

  const counts: Record<string, number> = {};
  for (const r of rows) {
    counts[r.activity_id] = Number(r.count) || 0;
  }
  return counts;
}

/**
 * 9. getDashboardData
 */
export function getDashboardData(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): DashboardData {
  const db = dbInstance || getDb();

  // Ensure user exists (mark is_demo ONLY for synthetic demo-user)
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    userId,
    userId === DEMO_USER_ID ? 1 : 0,
    new Date().toISOString()
  );

  const userRow = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(userId) as UserRow;

  const user: User = {
    id: userRow.id,
    created_at: userRow.created_at,
  };

  const recentCheckins = getRecentCheckins(userId, 15, db);
  const recentSessions = getRecentSessions(userId, 15, db);

  // Total session stats
  const totalSessionsRow = db
    .prepare(`SELECT COUNT(*) as count FROM sessions WHERE user_id = ?`)
    .get(userId) as { count: number };
  const totalSessions = totalSessionsRow?.count || 0;

  const completedSessionsRow = db
    .prepare(`SELECT COUNT(*) as count FROM sessions WHERE user_id = ? AND completed = 1`)
    .get(userId) as { count: number };
  const completedSessions = completedSessionsRow?.count || 0;

  // Calculate total minutes practiced across all completed sessions
  const allCompletedSessions = db
    .prepare(`SELECT activity_id FROM sessions WHERE user_id = ? AND completed = 1`)
    .all(userId) as { activity_id: string }[];

  let totalMinutesPracticed = 0;
  for (const s of allCompletedSessions) {
    const act = getActivityById(s.activity_id);
    totalMinutesPracticed += act?.duration_minutes || 2;
  }

  const completionRate =
    totalSessions > 0 ? Math.round((completedSessions / totalSessions) * 100) : 0;

  // Mood counts
  const moodCounts: Record<Mood, number> = {
    Anxious: 0,
    Stressed: 0,
    Sad: 0,
    Overwhelmed: 0,
    Okay: 0,
  };

  const checkinMoodRows = db
    .prepare(
      `SELECT mood, COUNT(*) as count FROM checkins WHERE user_id = ? GROUP BY mood`
    )
    .all(userId) as { mood: string; count: number }[];

  for (const row of checkinMoodRows) {
    if (row.mood in moodCounts) {
      moodCounts[row.mood as Mood] = row.count;
    }
  }

  // Activity type counts
  const activityTypeCounts: Record<ActivityType, number> = {
    breathing: 0,
    grounding: 0,
    journaling: 0,
    break: 0,
  };

  const sessionActivities = db
    .prepare(`SELECT activity_id FROM sessions WHERE user_id = ?`)
    .all(userId) as { activity_id: string }[];

  for (const s of sessionActivities) {
    const act = getActivityById(s.activity_id);
    if (act && act.type in activityTypeCounts) {
      activityTypeCounts[act.type]++;
    }
  }

  const playbookSummary = getPlaybookSummary(userId, db);

  return {
    user,
    recentCheckins,
    recentSessions,
    stats: {
      totalSessions,
      completedSessions,
      totalMinutesPracticed,
      completionRate,
      moodCounts,
      activityTypeCounts,
    },
    playbookSummary,
  };
}

/**
 * 10. deleteAllUserData
 * Removes all checkins, sessions, feedback, journal entries, preferences, and pending followups for the user.
 * Preserves the user record (or re-seeds) so foreign keys work.
 */
export function deleteAllUserData(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): void {
  const db = dbInstance || getDb();

  const transaction = db.transaction(() => {
    db.prepare(`DELETE FROM reminders WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM prepare_events WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM parked_thoughts WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM pending_followups WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM user_preferences WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM journal_entries WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM feedback WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
    db.prepare(`DELETE FROM checkins WHERE user_id = ?`).run(userId);
    // Keep user row so subsequent writes have a valid user_id
    db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
      userId,
      userId === DEMO_USER_ID ? 1 : 0,
      new Date().toISOString()
    );
  });

  transaction();
}

/**
 * 11. Playbook Preferences, Feedback Observations & Delayed Follow-Ups (Phase 3)
 */
export function getFeedbackObservations(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): FeedbackObservation[] {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(
      `
      SELECT f.*, s.activity_id, COALESCE(f.mood, c.mood) as resolved_mood, c.note as checkin_note
      FROM feedback f
      INNER JOIN sessions s ON f.session_id = s.id AND s.user_id = f.user_id
      LEFT JOIN checkins c ON s.checkin_id = c.id AND c.user_id = f.user_id
      WHERE f.user_id = ?
      ORDER BY f.created_at DESC, f.rowid DESC
    `
    )
    .all(userId) as (FeedbackRow & {
    activity_id: string;
    resolved_mood?: string | null;
    checkin_note?: string | null;
  })[];

  return rows.map((row) => {
    const base = mapFeedback(row);
    let derivedTheme = base.theme;
    if (!derivedTheme && row.checkin_note) {
      const detected = detectThemes(row.checkin_note).filter((t) => t !== 'general');
      derivedTheme = detected[0] || null;
    }
    return {
      ...base,
      activity_id: row.activity_id,
      mood: (row.resolved_mood as Mood | null) ?? base.mood ?? null,
      theme: derivedTheme,
      time_context: base.time_context || deriveTimeOfDayContext(row.created_at),
    };
  });
}

export function getUserPreferences(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): UserPlaybookPreferences {
  const db = dbInstance || getDb();
  const existing = db
    .prepare(`SELECT * FROM user_preferences WHERE user_id = ?`)
    .get(userId) as UserPreferencesRow | undefined;

  if (existing) {
    return mapUserPreferences(existing);
  }

  const now = new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    userId,
    userId === DEMO_USER_ID ? 1 : 0,
    now
  );
  db.prepare(
    `INSERT OR IGNORE INTO user_preferences (user_id, saved_activity_ids, disliked_activity_ids, excluded_activity_ids, excluded_types, followup_delay_minutes, followup_opt_in, updated_at)
     VALUES (?, '[]', '[]', '[]', '[]', 15, 0, ?)`
  ).run(userId, now);

  const inserted = db
    .prepare(`SELECT * FROM user_preferences WHERE user_id = ?`)
    .get(userId) as UserPreferencesRow;
  return mapUserPreferences(inserted);
}

export function updateUserPreferences(
  userId: string,
  patch: Partial<{
    saved_activity_ids: string[];
    disliked_activity_ids: string[];
    excluded_activity_ids: string[];
    excluded_types: ActivityType[];
    preferred_duration: number | null;
    preferred_guidance_length: 'short' | 'standard' | 'detailed' | null;
    followup_delay_minutes: 15 | 20;
    followup_opt_in: boolean;
    sleep_start_hour: number | null;
    sleep_end_hour: number | null;
    night_auto_suggest: boolean;
    reminders_enabled: boolean;
    morning_brief_hour: number | null;
    event_reminder_minutes_before: number | null;
    browser_notifications_enabled: boolean;
  }>,
  dbInstance?: Database.Database
): UserPlaybookPreferences {
  const db = dbInstance || getDb();
  const current = getUserPreferences(userId, db);
  const now = new Date().toISOString();

  const next: UserPlaybookPreferences = {
    ...current,
    saved_activity_ids: patch.saved_activity_ids ?? current.saved_activity_ids,
    disliked_activity_ids: patch.disliked_activity_ids ?? current.disliked_activity_ids,
    excluded_activity_ids: patch.excluded_activity_ids ?? current.excluded_activity_ids,
    excluded_types: patch.excluded_types ?? current.excluded_types,
    preferred_duration:
      patch.preferred_duration !== undefined ? patch.preferred_duration : current.preferred_duration,
    preferred_guidance_length:
      patch.preferred_guidance_length !== undefined
        ? patch.preferred_guidance_length
        : current.preferred_guidance_length,
    followup_delay_minutes:
      patch.followup_delay_minutes ?? current.followup_delay_minutes,
    followup_opt_in: patch.followup_opt_in ?? current.followup_opt_in,
    sleep_start_hour:
      patch.sleep_start_hour !== undefined ? patch.sleep_start_hour : current.sleep_start_hour,
    sleep_end_hour:
      patch.sleep_end_hour !== undefined ? patch.sleep_end_hour : current.sleep_end_hour,
    night_auto_suggest:
      patch.night_auto_suggest !== undefined ? patch.night_auto_suggest : current.night_auto_suggest,
    reminders_enabled:
      patch.reminders_enabled !== undefined ? patch.reminders_enabled : current.reminders_enabled ?? true,
    morning_brief_hour:
      patch.morning_brief_hour !== undefined ? patch.morning_brief_hour : current.morning_brief_hour ?? 8,
    event_reminder_minutes_before:
      patch.event_reminder_minutes_before !== undefined
        ? patch.event_reminder_minutes_before
        : current.event_reminder_minutes_before ?? 60,
    browser_notifications_enabled:
      patch.browser_notifications_enabled !== undefined
        ? patch.browser_notifications_enabled
        : current.browser_notifications_enabled ?? false,
    updated_at: now,
  };

  db.prepare(
    `UPDATE user_preferences
     SET saved_activity_ids = ?,
         disliked_activity_ids = ?,
         excluded_activity_ids = ?,
         excluded_types = ?,
         preferred_duration = ?,
         preferred_guidance_length = ?,
         followup_delay_minutes = ?,
         followup_opt_in = ?,
         sleep_start_hour = ?,
         sleep_end_hour = ?,
         night_auto_suggest = ?,
         reminders_enabled = ?,
         morning_brief_hour = ?,
         event_reminder_minutes_before = ?,
         browser_notifications_enabled = ?,
         updated_at = ?
     WHERE user_id = ?`
  ).run(
    JSON.stringify(Array.from(new Set(next.saved_activity_ids))),
    JSON.stringify(Array.from(new Set(next.disliked_activity_ids))),
    JSON.stringify(Array.from(new Set(next.excluded_activity_ids))),
    JSON.stringify(Array.from(new Set(next.excluded_types))),
    next.preferred_duration,
    next.preferred_guidance_length,
    next.followup_delay_minutes,
    next.followup_opt_in ? 1 : 0,
    next.sleep_start_hour ?? null,
    next.sleep_end_hour ?? null,
    next.night_auto_suggest ? 1 : 0,
    next.reminders_enabled === false ? 0 : 1,
    next.morning_brief_hour ?? 8,
    next.event_reminder_minutes_before ?? 60,
    next.browser_notifications_enabled ? 1 : 0,
    now,
    userId
  );

  return next;
}

export function resetLearnedPreferences(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): UserPlaybookPreferences {
  const db = dbInstance || getDb();
  getUserPreferences(userId, db);
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE user_preferences
     SET learning_reset_at = ?,
         disliked_activity_ids = '[]',
         updated_at = ?
     WHERE user_id = ?`
  ).run(now, now, userId);
  return getUserPreferences(userId, db);
}

export function createPendingFollowup(
  data: {
    userId: string;
    sessionId: string;
    delayMinutes?: number;
    createdAt?: string;
  },
  dbInstance?: Database.Database
): PendingFollowup {
  const db = dbInstance || getDb();
  const ownedSession = db
    .prepare(`SELECT id, activity_id FROM sessions WHERE id = ? AND user_id = ?`)
    .get(data.sessionId, data.userId) as { id: string; activity_id: string } | undefined;

  if (!ownedSession) {
    throw new Error(`Session ${data.sessionId} not found for user ${data.userId}`);
  }

  const existing = db
    .prepare(`SELECT * FROM pending_followups WHERE session_id = ? AND user_id = ? LIMIT 1`)
    .get(data.sessionId, data.userId) as PendingFollowupRow | undefined;

  if (existing) {
    const act = getActivityById(existing.activity_id);
    return {
      id: existing.id,
      user_id: existing.user_id,
      session_id: existing.session_id,
      activity_id: existing.activity_id,
      activity_title: act?.title,
      due_at: existing.due_at,
      is_due: Date.now() >= new Date(existing.due_at).getTime(),
      dismissed: Boolean(existing.dismissed),
      answered_at: existing.answered_at,
      created_at: existing.created_at,
    };
  }

  const id = crypto.randomUUID();
  const nowDate = data.createdAt ? new Date(data.createdAt) : new Date();
  const mins = data.delayMinutes && data.delayMinutes >= 15 && data.delayMinutes <= 20 ? data.delayMinutes : 15;
  const dueAt = new Date(nowDate.getTime() + mins * 60 * 1000).toISOString();
  const createdAt = nowDate.toISOString();

  db.prepare(
    `INSERT INTO pending_followups (id, user_id, session_id, activity_id, due_at, dismissed, answered_at, created_at)
     VALUES (?, ?, ?, ?, ?, 0, NULL, ?)`
  ).run(id, data.userId, data.sessionId, ownedSession.activity_id, dueAt, createdAt);

  const act = getActivityById(ownedSession.activity_id);
  return {
    id,
    user_id: data.userId,
    session_id: data.sessionId,
    activity_id: ownedSession.activity_id,
    activity_title: act?.title,
    due_at: dueAt,
    is_due: Date.now() >= new Date(dueAt).getTime(),
    dismissed: false,
    answered_at: null,
    created_at: createdAt,
  };
}

export function listPendingFollowups(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): PendingFollowup[] {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(
      `SELECT * FROM pending_followups WHERE user_id = ? AND dismissed = 0 AND answered_at IS NULL ORDER BY due_at ASC`
    )
    .all(userId) as PendingFollowupRow[];

  const nowMs = Date.now();
  return rows.map((r) => ({
    id: r.id,
    user_id: r.user_id,
    session_id: r.session_id,
    activity_id: r.activity_id,
    activity_title: getActivityById(r.activity_id)?.title,
    due_at: r.due_at,
    is_due: nowMs >= new Date(r.due_at).getTime(),
    dismissed: Boolean(r.dismissed),
    answered_at: r.answered_at,
    created_at: r.created_at,
  }));
}

export function dismissPendingFollowup(
  userId: string,
  followupId: string,
  dbInstance?: Database.Database
): void {
  const db = dbInstance || getDb();
  db.prepare(`UPDATE pending_followups SET dismissed = 1 WHERE id = ? AND user_id = ?`).run(
    followupId,
    userId
  );
}

export function getPlaybookSummary(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): PlaybookSummary {
  const db = dbInstance || getDb();
  const preferences = getUserPreferences(userId, db);
  const allObservations = getFeedbackObservations(userId, db);

  const cutoffMs = preferences.learning_reset_at
    ? new Date(preferences.learning_reset_at).getTime()
    : 0;
  const activeObservations = allObservations.filter((o) => {
    if (cutoffMs > 0) {
      const t = new Date(o.created_at).getTime();
      if (!Number.isNaN(t) && t < cutoffMs) return false;
    }
    return true;
  });

  // Deduplicate per session_id for counts
  const uniqueBySession = new Map<string, FeedbackObservation>();
  for (const o of activeObservations) {
    if (!uniqueBySession.has(o.session_id)) {
      uniqueBySession.set(o.session_id, o);
    }
  }

  const ratingCounts = { yes: 0, a_little: 0, no: 0, uncomfortable: 0 };
  const distressMeasurements: DistressPairMeasurement[] = [];

  for (const o of uniqueBySession.values()) {
    const r = o.delayed_rating || o.rating;
    if (r === 'yes') ratingCounts.yes++;
    else if (r === 'a_little') ratingCounts.a_little++;
    else ratingCounts.no++;
    if (o.uncomfortable) ratingCounts.uncomfortable++;

    if (typeof o.distress_before === 'number' && typeof o.distress_after === 'number') {
      const act = getActivityById(o.activity_id);
      distressMeasurements.push({
        session_id: o.session_id,
        activity_id: o.activity_id,
        activity_title: act?.title || o.activity_id,
        before: o.distress_before,
        after: o.distress_after,
        delta: o.distress_after - o.distress_before,
        rating: r,
        created_at: o.created_at,
      });
    }
  }

  const { positivePatterns, negativeExperiences } = buildObservedPatterns(
    activeObservations,
    preferences
  );
  const pendingFollowups = listPendingFollowups(userId, db);

  return {
    preferences,
    observedPatterns: positivePatterns,
    negativeExperiences,
    pendingFollowups,
    distressMeasurements: distressMeasurements.slice(0, 10),
    totalObservations: uniqueBySession.size,
    ratingCounts,
  };
}

/**
 * 12. Parked Thoughts & Morning Brief Persistence (Phase 4 Night Mode)
 * Concerns stay un-resolved unless explicitly marked resolved by the user.
 */
export function createParkedThought(
  data: {
    userId: string;
    rawConcern: string;
    approvedSummary: string;
    savedContext?: string | null;
    nextStep?: string | null;
    sleepWindowUsed?: boolean;
    id?: string;
    createdAt?: string;
  },
  dbInstance?: Database.Database
): ParkedThought {
  const db = dbInstance || getDb();
  const id = data.id || crypto.randomUUID();
  const now = data.createdAt || new Date().toISOString();

  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    data.userId,
    data.userId === DEMO_USER_ID ? 1 : 0,
    now
  );

  db.prepare(
    `INSERT INTO parked_thoughts (
      id, user_id, raw_concern, approved_summary, saved_context, next_step,
      status, sleep_window_used, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'parked', ?, ?, ?)`
  ).run(
    id,
    data.userId,
    data.rawConcern.slice(0, 1000),
    data.approvedSummary.slice(0, 400),
    data.savedContext ? data.savedContext.slice(0, 400) : null,
    data.nextStep ? data.nextStep.slice(0, 300) : null,
    data.sleepWindowUsed ? 1 : 0,
    now,
    now
  );

  const row = db
    .prepare(`SELECT * FROM parked_thoughts WHERE id = ? AND user_id = ?`)
    .get(id, data.userId) as ParkedThoughtRow;
  return mapParkedThought(row);
}

export function listParkedThoughts(
  userId: string = DEMO_USER_ID,
  options: { includeResolved?: boolean } = {},
  dbInstance?: Database.Database
): ParkedThought[] {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(
      `SELECT * FROM parked_thoughts
       WHERE user_id = ?
         AND (? = 1 OR status != 'resolved')
       ORDER BY created_at DESC`
    )
    .all(userId, options.includeResolved === false ? 0 : 1) as ParkedThoughtRow[];

  return rows.map(mapParkedThought);
}

export function updateParkedThought(
  userId: string,
  thoughtId: string,
  patch: Partial<{
    status: ParkedThoughtStatus;
    approved_summary: string;
    next_step: string | null;
    saved_context: string | null;
  }>,
  dbInstance?: Database.Database
): ParkedThought | null {
  const db = dbInstance || getDb();
  const existing = db
    .prepare(`SELECT * FROM parked_thoughts WHERE id = ? AND user_id = ?`)
    .get(thoughtId, userId) as ParkedThoughtRow | undefined;

  if (!existing) return null;

  const now = new Date().toISOString();
  const nextStatus = patch.status ?? (existing.status as ParkedThoughtStatus);
  const nextSummary =
    patch.approved_summary !== undefined
      ? patch.approved_summary.slice(0, 400)
      : existing.approved_summary;
  const nextStep =
    patch.next_step !== undefined
      ? patch.next_step ? patch.next_step.slice(0, 300) : null
      : existing.next_step;
  const nextContext =
    patch.saved_context !== undefined
      ? patch.saved_context ? patch.saved_context.slice(0, 400) : null
      : existing.saved_context;

  db.prepare(
    `UPDATE parked_thoughts
     SET status = ?, approved_summary = ?, next_step = ?, saved_context = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextStatus, nextSummary, nextStep, nextContext, now, thoughtId, userId);

  const updated = db
    .prepare(`SELECT * FROM parked_thoughts WHERE id = ? AND user_id = ?`)
    .get(thoughtId, userId) as ParkedThoughtRow;
  return mapParkedThought(updated);
}

export function deleteParkedThought(
  userId: string,
  thoughtId: string,
  dbInstance?: Database.Database
): boolean {
  const db = dbInstance || getDb();
  const res = db
    .prepare(`DELETE FROM parked_thoughts WHERE id = ? AND user_id = ?`)
    .run(thoughtId, userId);
  return res.changes > 0;
}

function mapPrepareEvent(row: PrepareEventRow): PrepareEvent {
  let turns: RehearsalTurnFeedback[] = [];
  let coping_card: CopingCard | null = null;
  let post_feedback: PrepareEventPostFeedback | null = null;

  try {
    const parsedTurns = JSON.parse(row.turns_json);
    if (Array.isArray(parsedTurns)) turns = parsedTurns;
  } catch {
    turns = [];
  }
  if (row.coping_card_json) {
    try {
      coping_card = JSON.parse(row.coping_card_json) as CopingCard;
    } catch {
      coping_card = null;
    }
  }
  if (row.post_feedback_json) {
    try {
      post_feedback = JSON.parse(row.post_feedback_json) as PrepareEventPostFeedback;
    } catch {
      post_feedback = null;
    }
  }

  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    event_type: row.event_type as PrepareEventType,
    event_datetime: row.event_datetime,
    main_concern: row.main_concern,
    preparation_goal: row.preparation_goal,
    practice_intensity: row.practice_intensity === 'moderate' ? 'moderate' : 'gentle',
    max_turns: row.max_turns,
    turns_completed: row.turns_completed,
    turns,
    coping_card,
    post_feedback,
    status:
      row.status === 'paused' || row.status === 'completed'
        ? row.status
        : 'upcoming',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createPrepareEvent(
  data: {
    userId: string;
    title: string;
    eventType: PrepareEventType;
    eventDatetime?: string | null;
    mainConcern: string;
    preparationGoal: string;
    practiceIntensity?: PracticeIntensity;
    maxTurns?: number;
    copingCard?: CopingCard | null;
    id?: string;
  },
  dbInstance?: Database.Database
): PrepareEvent {
  const db = dbInstance || getDb();
  const id = data.id || crypto.randomUUID();
  const now = new Date().toISOString();
  const maxTurns = Math.max(1, Math.min(3, data.maxTurns ?? 2));
  const intensity: PracticeIntensity = data.practiceIntensity === 'moderate' ? 'moderate' : 'gentle';

  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    data.userId,
    data.userId === DEMO_USER_ID ? 1 : 0,
    now
  );

  db.prepare(
    `INSERT INTO prepare_events (
      id, user_id, title, event_type, event_datetime, main_concern, preparation_goal,
      practice_intensity, max_turns, turns_completed, turns_json, coping_card_json,
      post_feedback_json, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '[]', ?, NULL, 'upcoming', ?, ?)`
  ).run(
    id,
    data.userId,
    data.title.slice(0, 120),
    data.eventType,
    data.eventDatetime ? data.eventDatetime.slice(0, 64) : null,
    data.mainConcern.slice(0, 500),
    data.preparationGoal.slice(0, 300),
    intensity,
    maxTurns,
    data.copingCard ? JSON.stringify(data.copingCard) : null,
    now,
    now
  );

  const row = db
    .prepare(`SELECT * FROM prepare_events WHERE id = ? AND user_id = ?`)
    .get(id, data.userId) as PrepareEventRow;
  return mapPrepareEvent(row);
}

export function getPrepareEventById(
  eventId: string,
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): PrepareEvent | null {
  const db = dbInstance || getDb();
  const row = db
    .prepare(`SELECT * FROM prepare_events WHERE id = ? AND user_id = ?`)
    .get(eventId, userId) as PrepareEventRow | undefined;
  return row ? mapPrepareEvent(row) : null;
}

export function listPrepareEvents(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): PrepareEvent[] {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(`SELECT * FROM prepare_events WHERE user_id = ? ORDER BY created_at DESC`)
    .all(userId) as PrepareEventRow[];
  return rows.map(mapPrepareEvent);
}

export function updatePrepareEvent(
  userId: string,
  eventId: string,
  patch: Partial<{
    turns: RehearsalTurnFeedback[];
    turns_completed: number;
    coping_card: CopingCard | null;
    post_feedback: PrepareEventPostFeedback | null;
    status: 'upcoming' | 'paused' | 'completed';
  }>,
  dbInstance?: Database.Database
): PrepareEvent | null {
  const db = dbInstance || getDb();
  const existing = db
    .prepare(`SELECT * FROM prepare_events WHERE id = ? AND user_id = ?`)
    .get(eventId, userId) as PrepareEventRow | undefined;

  if (!existing) return null;

  const now = new Date().toISOString();
  const nextTurnsJson =
    patch.turns !== undefined ? JSON.stringify(patch.turns) : existing.turns_json;
  const nextCompleted =
    patch.turns_completed !== undefined ? patch.turns_completed : existing.turns_completed;
  const nextCardJson =
    patch.coping_card !== undefined
      ? patch.coping_card
        ? JSON.stringify(patch.coping_card)
        : null
      : existing.coping_card_json;
  const nextPostFbJson =
    patch.post_feedback !== undefined
      ? patch.post_feedback
        ? JSON.stringify(patch.post_feedback)
        : null
      : existing.post_feedback_json;
  const nextStatus = patch.status ?? existing.status;

  db.prepare(
    `UPDATE prepare_events
     SET turns_json = ?, turns_completed = ?, coping_card_json = ?, post_feedback_json = ?, status = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(
    nextTurnsJson,
    nextCompleted,
    nextCardJson,
    nextPostFbJson,
    nextStatus,
    now,
    eventId,
    userId
  );

  return getPrepareEventById(eventId, userId, db);
}

export function deletePrepareEvent(
  userId: string,
  eventId: string,
  dbInstance?: Database.Database
): boolean {
  const db = dbInstance || getDb();
  const res = db
    .prepare(`DELETE FROM prepare_events WHERE id = ? AND user_id = ?`)
    .run(eventId, userId);
  db.prepare(`DELETE FROM reminders WHERE user_id = ? AND reference_id = ?`).run(userId, eventId);
  return res.changes > 0;
}

/**
 * 14. Unified Proactive Follow-Ups & Reminders (Phase 6)
 * Covers completed exercise follow-ups, upcoming events, Morning Brief, and optional post-event reflections.
 * Strictly non-sensitive titles; never predicts mental health crises or claims background push while closed.
 */
export function ensureReminderRecord(
  data: {
    userId: string;
    kind: ReminderKind;
    referenceId?: string | null;
    title: string;
    actionHref: string;
    dueAt: string;
  },
  dbInstance?: Database.Database
): ReminderItem {
  const db = dbInstance || getDb();
  const existing = data.referenceId
    ? (db
        .prepare(
          `SELECT * FROM reminders WHERE user_id = ? AND kind = ? AND reference_id = ? LIMIT 1`
        )
        .get(data.userId, data.kind, data.referenceId) as ReminderRow | undefined)
    : undefined;

  if (existing) {
    return mapReminder(existing);
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO users (id, is_demo, created_at) VALUES (?, ?, ?)`).run(
    data.userId,
    data.userId === DEMO_USER_ID ? 1 : 0,
    now
  );

  db.prepare(
    `INSERT INTO reminders (id, user_id, kind, reference_id, title, action_href, due_at, status, postponed_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`
  ).run(
    id,
    data.userId,
    data.kind,
    data.referenceId ?? null,
    data.title.slice(0, 140),
    data.actionHref.slice(0, 120),
    data.dueAt,
    now,
    now
  );

  const inserted = db
    .prepare(`SELECT * FROM reminders WHERE id = ? AND user_id = ?`)
    .get(id, data.userId) as ReminderRow;
  return mapReminder(inserted);
}

export function listReminders(
  userId: string = DEMO_USER_ID,
  options: { includeInactive?: boolean } = {},
  dbInstance?: Database.Database
): ReminderItem[] {
  const db = dbInstance || getDb();
  const rows = db
    .prepare(
      `SELECT * FROM reminders
       WHERE user_id = ?
         AND (? = 1 OR status = 'pending')
       ORDER BY due_at ASC`
    )
    .all(userId, options.includeInactive ? 1 : 0) as ReminderRow[];
  return rows.map(mapReminder);
}

export function getReminderById(
  reminderId: string,
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): ReminderItem | null {
  const db = dbInstance || getDb();
  const row = db
    .prepare(`SELECT * FROM reminders WHERE id = ? AND user_id = ?`)
    .get(reminderId, userId) as ReminderRow | undefined;
  return row ? mapReminder(row) : null;
}

export function updateReminderStatus(
  userId: string,
  reminderId: string,
  status: ReminderStatus,
  dbInstance?: Database.Database
): ReminderItem | null {
  const db = dbInstance || getDb();
  const now = new Date().toISOString();
  const res = db
    .prepare(`UPDATE reminders SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?`)
    .run(status, now, reminderId, userId);
  if (res.changes === 0) return null;
  return getReminderById(reminderId, userId, db);
}

export function completeRemindersByReference(
  userId: string,
  referenceId: string,
  kinds?: ReminderKind[],
  dbInstance?: Database.Database
): void {
  const db = dbInstance || getDb();
  const now = new Date().toISOString();
  if (kinds && kinds.length > 0) {
    const placeholders = kinds.map(() => '?').join(',');
    db.prepare(
      `UPDATE reminders SET status = 'completed', updated_at = ? WHERE user_id = ? AND reference_id = ? AND status = 'pending' AND kind IN (${placeholders})`
    ).run(now, userId, referenceId, ...kinds);
  } else {
    db.prepare(
      `UPDATE reminders SET status = 'completed', updated_at = ? WHERE user_id = ? AND reference_id = ? AND status = 'pending'`
    ).run(now, userId, referenceId);
  }
}

export function postponeReminder(
  userId: string,
  reminderId: string,
  addMinutes: number = 30,
  dbInstance?: Database.Database
): ReminderItem | null {
  const db = dbInstance || getDb();
  const existing = getReminderById(reminderId, userId, db);
  if (!existing) return null;

  const baseMs = Math.max(Date.now(), new Date(existing.due_at).getTime() || Date.now());
  const nextDueAt = new Date(baseMs + Math.max(5, Math.min(1440, addMinutes)) * 60 * 1000).toISOString();
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE reminders
     SET due_at = ?, status = 'pending', postponed_count = postponed_count + 1, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextDueAt, now, reminderId, userId);

  return getReminderById(reminderId, userId, db);
}

export function deleteReminder(
  userId: string,
  reminderId: string,
  dbInstance?: Database.Database
): boolean {
  const db = dbInstance || getDb();
  const res = db
    .prepare(`DELETE FROM reminders WHERE id = ? AND user_id = ?`)
    .run(reminderId, userId);
  return res.changes > 0;
}

/**
 * Synchronizes persisted due-time reminder records from:
 * 1) pending exercise follow-ups
 * 2) upcoming prepare_events with event_datetime
 * 3) parked thoughts needing Morning Brief review
 * 4) completed or past prepare_events awaiting optional post-event reflection
 */
export function syncUserReminders(
  userId: string = DEMO_USER_ID,
  dbInstance?: Database.Database
): ReminderItem[] {
  const db = dbInstance || getDb();
  const prefs = getUserPreferences(userId, db);
  if (prefs.reminders_enabled === false) {
    return [];
  }

  // 1. Exercise follow-ups
  const followups = listPendingFollowups(userId, db);
  for (const f of followups) {
    ensureReminderRecord(
      {
        userId,
        kind: 'exercise_followup',
        referenceId: f.session_id,
        title: f.activity_title
          ? `Check back on ${f.activity_title}`
          : 'Check back on your recent wellbeing practice',
        actionHref: '/playbook',
        dueAt: f.due_at,
      },
      db
    );
  }

  // 2 & 4. Upcoming prepare events + post-event reflections
  const events = listPrepareEvents(userId, db);
  const minsBefore = Math.max(5, Math.min(720, prefs.event_reminder_minutes_before ?? 60));
  for (const ev of events) {
    const evDate = ev.event_datetime ? new Date(ev.event_datetime) : null;
    const validEvDate = evDate && !Number.isNaN(evDate.getTime()) ? evDate : null;

    if (validEvDate && ev.status !== 'completed' && !ev.post_feedback) {
      const dueMs = validEvDate.getTime() - minsBefore * 60 * 1000;
      ensureReminderRecord(
        {
          userId,
          kind: 'upcoming_event',
          referenceId: ev.id,
          title: `Prepare Me coping card ready for "${ev.title.slice(0, 48)}"`,
          actionHref: '/prepare-me',
          dueAt: new Date(dueMs).toISOString(),
        },
        db
      );
    }

    const eventPassed = validEvDate ? Date.now() >= validEvDate.getTime() + 60 * 60 * 1000 : false;
    if ((ev.status === 'completed' || eventPassed) && !ev.post_feedback) {
      const reflectionDue = validEvDate
        ? new Date(validEvDate.getTime() + 60 * 60 * 1000).toISOString()
        : new Date(Date.now() + 15 * 60 * 1000).toISOString();
      ensureReminderRecord(
        {
          userId,
          kind: 'post_event_reflection',
          referenceId: ev.id,
          title: `Optional reflection on "${ev.title.slice(0, 48)}"`,
          actionHref: '/prepare-me',
          dueAt: reflectionDue,
        },
        db
      );
    }
  }

  // 3. Morning Brief reminder for active parked/deferred thoughts (one daily key)
  const activeParked = listParkedThoughts(userId, { includeResolved: false }, db).filter(
    (p) => p.status === 'parked' || p.status === 'deferred'
  );
  if (activeParked.length > 0) {
    const todayKey = `morning-brief-${new Date().toISOString().slice(0, 10)}`;
    const briefHour = Math.max(0, Math.min(23, prefs.morning_brief_hour ?? 8));
    const dueDate = new Date();
    dueDate.setHours(briefHour, 0, 0, 0);
    ensureReminderRecord(
      {
        userId,
        kind: 'morning_brief',
        referenceId: todayKey,
        title: `Morning Brief: ${activeParked.length} saved note${activeParked.length === 1 ? '' : 's'} to review`,
        actionHref: '/morning-brief',
        dueAt: dueDate.toISOString(),
      },
      db
    );
  }

  return listReminders(userId, { includeInactive: false }, db);
}
