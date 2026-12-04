export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ACTIVITY_TYPES, RATINGS } from '@/types';
import { getAllActivities } from '@/lib/catalog';
import {
  completeRemindersByReference,
  dismissPendingFollowup,
  getPlaybookSummary,
  getRecentCheckins,
  getRecentSessions,
  getUserPreferences,
  listParkedThoughts,
  listPrepareEvents,
  resetLearnedPreferences,
  saveFeedback,
  syncUserReminders,
  updateUserPreferences,
} from '@/lib/db';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

const patchPreferencesSchema = z.object({
  saved_activity_ids: z.array(z.string().min(1).max(80)).max(36).optional(),
  disliked_activity_ids: z.array(z.string().min(1).max(80)).max(36).optional(),
  excluded_activity_ids: z.array(z.string().min(1).max(80)).max(36).optional(),
  excluded_types: z.array(z.enum(ACTIVITY_TYPES)).max(4).optional(),
  preferred_duration: z.number().int().min(1).max(30).nullable().optional(),
  preferred_guidance_length: z.enum(['short', 'standard', 'detailed']).nullable().optional(),
  followup_delay_minutes: z.union([z.literal(15), z.literal(20)]).optional(),
  followup_opt_in: z.boolean().optional(),
  toggle_saved_activity_id: z.string().min(1).max(80).optional(),
  toggle_excluded_activity_id: z.string().min(1).max(80).optional(),
});

const postActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reset_learned') }),
  z.object({
    action: z.literal('dismiss_followup'),
    followupId: z.string().min(1),
  }),
  z.object({
    action: z.literal('answer_followup'),
    sessionId: z.string().min(1),
    rating: z.enum(RATINGS),
  }),
]);

export async function GET(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const url = new URL(request.url);
    const format = url.searchParams.get('format');
    const summary = getPlaybookSummary(session.userId);

    if (format === 'export') {
      const exportPayload = {
        exported_at: new Date().toISOString(),
        note: 'Non-clinical personal wellbeing history and self-reported preferences stored locally by Mindora.',
        playbook: summary,
        parked_thoughts: listParkedThoughts(session.userId, { includeResolved: true }),
        prepare_events: listPrepareEvents(session.userId),
        reminders: syncUserReminders(session.userId),
        recent_checkins: getRecentCheckins(session.userId, 50),
        recent_sessions: getRecentSessions(session.userId, 50),
        catalog_reference_count: getAllActivities().length,
      };
      return withSessionCookie(NextResponse.json(exportPayload), session);
    }

    return withSessionCookie(NextResponse.json(summary), session);
  } catch (error) {
    return withSessionCookie(
      NextResponse.json(
        { error: error instanceof Error ? error.message : 'Internal Server Error' },
        { status: 500 }
      ),
      session
    );
  }
}

export async function PATCH(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const parsed = patchPreferencesSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid playbook preferences', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const {
      toggle_saved_activity_id,
      toggle_excluded_activity_id,
      ...directPatch
    } = parsed.data;

    if (toggle_saved_activity_id || toggle_excluded_activity_id) {
      const current = getUserPreferences(session.userId);
      if (toggle_saved_activity_id) {
        const exists = current.saved_activity_ids.includes(toggle_saved_activity_id);
        directPatch.saved_activity_ids = exists
          ? current.saved_activity_ids.filter((id) => id !== toggle_saved_activity_id)
          : [...current.saved_activity_ids, toggle_saved_activity_id];
      }
      if (toggle_excluded_activity_id) {
        const exists = current.excluded_activity_ids.includes(toggle_excluded_activity_id);
        directPatch.excluded_activity_ids = exists
          ? current.excluded_activity_ids.filter((id) => id !== toggle_excluded_activity_id)
          : [...current.excluded_activity_ids, toggle_excluded_activity_id];
      }
    }

    updateUserPreferences(session.userId, directPatch);
    const updatedSummary = getPlaybookSummary(session.userId);
    return withSessionCookie(NextResponse.json(updatedSummary), session);
  } catch (error) {
    return withSessionCookie(
      NextResponse.json(
        { error: error instanceof Error ? error.message : 'Internal Server Error' },
        { status: 500 }
      ),
      session
    );
  }
}

export async function POST(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const parsed = postActionSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid playbook action', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const data = parsed.data;
    if (data.action === 'reset_learned') {
      resetLearnedPreferences(session.userId);
    } else if (data.action === 'dismiss_followup') {
      dismissPendingFollowup(session.userId, data.followupId);
    } else if (data.action === 'answer_followup') {
      saveFeedback({
        userId: session.userId,
        sessionId: data.sessionId,
        rating: data.rating,
        isDelayed: true,
      });
      completeRemindersByReference(session.userId, data.sessionId, ['exercise_followup']);
    }

    const updatedSummary = getPlaybookSummary(session.userId);
    return withSessionCookie(NextResponse.json(updatedSummary), session);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    return withSessionCookie(
      NextResponse.json({ error: msg }, { status: msg.includes('not found') ? 404 : 500 }),
      session
    );
  }
}
