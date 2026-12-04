export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';
import {
  createParkedThought,
  getUserPreferences,
  listParkedThoughts,
  updateUserPreferences,
} from '@/lib/db';
import { checkSafety, isUrgentNonDeferrableConcern } from '@/lib/safety';
import { isWithinSleepSchedule, prepareNightConcern } from '@/lib/night-mode';
import { MOODS } from '@/types';

const nightActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('extract'),
    concern: z.string().trim().min(1, 'Please enter what is on your mind').max(1000),
    mood: z.enum(MOODS).optional().default('Anxious'),
  }),
  z.object({
    action: z.literal('park'),
    raw_concern: z.string().trim().min(1).max(1000),
    approved_summary: z.string().trim().min(1, 'Please review or enter a summary').max(400),
    saved_context: z.string().max(400).nullable().optional(),
    next_step: z.string().max(300).nullable().optional(),
    sleep_window_used: z.boolean().optional(),
  }),
]);

const schedulePatchSchema = z.object({
  sleep_start_hour: z.number().int().min(0).max(23).nullable().optional(),
  sleep_end_hour: z.number().int().min(0).max(23).nullable().optional(),
  night_auto_suggest: z.boolean().optional(),
});

export async function GET(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const prefs = getUserPreferences(session.userId);
    const parked = listParkedThoughts(session.userId, { includeResolved: false });
    return withSessionCookie(
      NextResponse.json({
        preferences: {
          sleep_start_hour: prefs.sleep_start_hour ?? null,
          sleep_end_hour: prefs.sleep_end_hour ?? null,
          night_auto_suggest: Boolean(prefs.night_auto_suggest),
        },
        in_sleep_window: isWithinSleepSchedule(prefs),
        parked_count: parked.length,
      }),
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

export async function POST(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const parsed = nightActionSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid night mode request', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const data = parsed.data;
    if (data.action === 'extract') {
      const result = await prepareNightConcern({
        concern: data.concern,
        userId: session.userId,
        mood: data.mood,
      });
      return withSessionCookie(NextResponse.json(result), session);
    }

    // action === 'park': never park crisis or urgent situations
    const combined = `${data.raw_concern}\n${data.approved_summary}`;
    if (checkSafety(combined).triggered || isUrgentNonDeferrableConcern(combined)) {
      return withSessionCookie(
        NextResponse.json({
          safety: checkSafety(combined).triggered,
          urgentOrUnsafe: true,
          error:
            'Urgent or safety-sensitive situations cannot be deferred to morning thought parking.',
        }),
        session
      );
    }

    const prefs = getUserPreferences(session.userId);
    const parked = createParkedThought({
      userId: session.userId,
      rawConcern: data.raw_concern,
      approvedSummary: data.approved_summary,
      savedContext: data.saved_context ?? null,
      nextStep: data.next_step ?? null,
      sleepWindowUsed:
        data.sleep_window_used ?? isWithinSleepSchedule(prefs),
    });

    return withSessionCookie(NextResponse.json({ parked }), session);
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
    const parsed = schedulePatchSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid sleep schedule update', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const updated = updateUserPreferences(session.userId, parsed.data);
    return withSessionCookie(
      NextResponse.json({
        preferences: {
          sleep_start_hour: updated.sleep_start_hour ?? null,
          sleep_end_hour: updated.sleep_end_hour ?? null,
          night_auto_suggest: Boolean(updated.night_auto_suggest),
        },
        in_sleep_window: isWithinSleepSchedule(updated),
      }),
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
