export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';
import {
  deleteReminder,
  ensureReminderRecord,
  getReminderById,
  getUserPreferences,
  listReminders,
  postponeReminder,
  syncUserReminders,
  updateReminderStatus,
  updateUserPreferences,
} from '@/lib/db';
import { RemindersPayload } from '@/types';

const patchRemindersSchema = z.object({
  reminders_enabled: z.boolean().optional(),
  morning_brief_hour: z.number().int().min(0).max(23).optional(),
  event_reminder_minutes_before: z.number().int().min(5).max(720).optional(),
  followup_opt_in: z.boolean().optional(),
  followup_delay_minutes: z.union([z.literal(15), z.literal(20)]).optional(),
  browser_notifications_enabled: z.boolean().optional(),
});

const postReminderSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('dismiss'),
    reminderId: z.string().min(1),
  }),
  z.object({
    action: z.literal('complete'),
    reminderId: z.string().min(1),
  }),
  z.object({
    action: z.literal('postpone'),
    reminderId: z.string().min(1),
    minutes: z.number().int().min(5).max(1440).optional().default(30),
  }),
  z.object({
    action: z.literal('create'),
    kind: z.enum([
      'exercise_followup',
      'upcoming_event',
      'morning_brief',
      'post_event_reflection',
    ]),
    title: z.string().trim().min(1).max(120),
    action_href: z.string().trim().min(1).max(120).optional().default('/playbook'),
    due_at: z.string().min(1),
  }),
]);

function buildPayload(userId: string): RemindersPayload {
  const prefs = getUserPreferences(userId);
  const reminders =
    prefs.reminders_enabled === false ? [] : syncUserReminders(userId);

  return {
    reminders,
    due_count: reminders.filter((r) => r.is_due).length,
    preferences: {
      reminders_enabled: prefs.reminders_enabled !== false,
      morning_brief_hour: prefs.morning_brief_hour ?? 8,
      event_reminder_minutes_before: prefs.event_reminder_minutes_before ?? 60,
      followup_opt_in: Boolean(prefs.followup_opt_in),
      followup_delay_minutes: prefs.followup_delay_minutes,
      browser_notifications_enabled: Boolean(prefs.browser_notifications_enabled),
    },
  };
}

export async function GET(request: Request) {
  const session = resolveSessionUser(request);

  try {
    return withSessionCookie(NextResponse.json(buildPayload(session.userId)), session);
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
    const parsed = patchRemindersSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid reminder preferences', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    updateUserPreferences(session.userId, parsed.data);
    return withSessionCookie(NextResponse.json(buildPayload(session.userId)), session);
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
    const parsed = postReminderSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid reminder action', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const data = parsed.data;
    if (data.action === 'create') {
      ensureReminderRecord({
        userId: session.userId,
        kind: data.kind,
        title: data.title,
        actionHref: data.action_href,
        dueAt: data.due_at,
      });
    } else {
      const existing = getReminderById(data.reminderId, session.userId);
      if (!existing) {
        return withSessionCookie(
          NextResponse.json({ error: 'Reminder not found' }, { status: 404 }),
          session
        );
      }

      if (data.action === 'dismiss') {
        updateReminderStatus(session.userId, existing.id, 'dismissed');
      } else if (data.action === 'complete') {
        updateReminderStatus(session.userId, existing.id, 'completed');
      } else if (data.action === 'postpone') {
        postponeReminder(session.userId, existing.id, data.minutes);
      }
    }

    const payload = buildPayload(session.userId);
    // Keep any explicitly listed reminders accurate
    if (payload.preferences.reminders_enabled) {
      payload.reminders = listReminders(session.userId, { includeInactive: false });
      payload.due_count = payload.reminders.filter((r) => r.is_due).length;
    }

    return withSessionCookie(NextResponse.json(payload), session);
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

export async function DELETE(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return withSessionCookie(
        NextResponse.json({ error: 'id is required' }, { status: 400 }),
        session
      );
    }

    const deleted = deleteReminder(session.userId, id);
    if (!deleted) {
      return withSessionCookie(
        NextResponse.json({ error: 'Reminder not found' }, { status: 404 }),
        session
      );
    }

    return withSessionCookie(
      NextResponse.json({ deleted: true, ...buildPayload(session.userId) }),
      session
    );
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
