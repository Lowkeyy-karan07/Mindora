export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { RATINGS, THEMES } from '@/types';
import { createPendingFollowup, getUserPreferences, saveFeedback } from '@/lib/db';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

const feedbackSchema = z.object({
  sessionId: z.string().min(1, 'sessionId is required'),
  rating: z.enum(RATINGS),
  distressBefore: z.number().int().min(0).max(10).nullable().optional(),
  distressAfter: z.number().int().min(0).max(10).nullable().optional(),
  uncomfortable: z.boolean().optional(),
  stoppedEarly: z.boolean().optional(),
  helpedConcern: z.string().max(120).nullable().optional(),
  theme: z.enum(THEMES).nullable().optional(),
  isDelayed: z.boolean().optional(),
  scheduleFollowup: z.boolean().optional(),
  delayMinutes: z.union([z.literal(15), z.literal(20)]).optional(),
});

export async function POST(request: Request) {
  const userSession = resolveSessionUser(request);

  try {
    const body = await request.json();
    const result = feedbackSchema.safeParse(body);

    if (!result.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid feedback data', issues: result.error.issues },
          { status: 400 }
        ),
        userSession
      );
    }

    const {
      sessionId,
      rating,
      distressBefore,
      distressAfter,
      uncomfortable,
      stoppedEarly,
      helpedConcern,
      theme,
      isDelayed,
      scheduleFollowup,
      delayMinutes,
    } = result.data;

    const feedback = saveFeedback({
      userId: userSession.userId,
      sessionId,
      rating,
      distressBefore,
      distressAfter,
      uncomfortable,
      stoppedEarly,
      helpedConcern,
      theme,
      isDelayed,
    });

    // Optional delayed follow-up stored locally only when user explicitly opts in or already enabled it
    let pendingFollowup = null;
    if (!isDelayed) {
      const prefs = getUserPreferences(userSession.userId);
      if (scheduleFollowup === true || (scheduleFollowup !== false && prefs.followup_opt_in)) {
        pendingFollowup = createPendingFollowup({
          userId: userSession.userId,
          sessionId,
          delayMinutes: delayMinutes ?? prefs.followup_delay_minutes,
        });
      }
    }

    return withSessionCookie(
      NextResponse.json({
        feedback,
        duplicate: Boolean(feedback.duplicate),
        pendingFollowup,
      }),
      userSession
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    const status = msg.includes('not found') ? 404 : 500;
    return withSessionCookie(NextResponse.json({ error: msg }, { status }), userSession);
  }
}
