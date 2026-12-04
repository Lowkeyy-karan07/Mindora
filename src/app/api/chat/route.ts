import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkSafety } from '@/lib/safety';
import { getCheckinById, getLatestFeedbackPerActivity, getRecentSessions } from '@/lib/db';
import { detectThemes } from '@/lib/recommender/themes';
import { getAllActivities } from '@/lib/catalog';
import { rankActivities } from '@/lib/recommender/rules';
import { recommend } from '@/lib/recommender';
import {
  manualConcernInputSchema,
  priorityOverrideValueSchema,
} from '@/lib/recommender/schema';
import { handleChatRefinement } from '@/lib/chat/ai';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';
import { ACTIVITY_TYPES, Activity } from '@/types';

export const runtime = 'nodejs';

const chatRequestSchema = z.object({
  checkinId: z.string().min(1, 'checkinId is required'),
  message: z
    .string()
    .min(1, 'message is required')
    .max(300, 'message cannot exceed 300 characters'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1000),
        personalised_by: z.enum(['ai', 'rules']).optional(),
      })
    )
    .max(6)
    .optional()
    .default([]),
  current_activity_ids: z.array(z.string()).optional(),
  replan_concerns: z.boolean().optional(),
  priority_overrides: z.record(z.string(), priorityOverrideValueSchema).optional(),
  manual_concerns: z.array(manualConcernInputSchema).max(6).optional(),
  constraints: z
    .object({
      maxMinutes: z.number().min(1).max(60).optional(),
      excludeTypes: z.array(z.enum(ACTIVITY_TYPES)).optional(),
      environment: z
        .enum(['any', 'quiet_discreet', 'home_private', 'work_study', 'outdoors'])
        .optional(),
      isNighttime: z.boolean().optional(),
      discreetOnly: z.boolean().optional(),
      lowEffortOnly: z.boolean().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const userSession = resolveSessionUser(req);

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody) {
      return withSessionCookie(
        NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 }),
        userSession
      );
    }

    const parseResult = chatRequestSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid request', details: parseResult.error.flatten() },
          { status: 400 }
        ),
        userSession
      );
    }

    const {
      checkinId,
      message,
      history,
      current_activity_ids,
      replan_concerns,
      priority_overrides,
      manual_concerns,
      constraints,
    } = parseResult.data;

    // 1. Safety check FIRST: If crisis detected, return safety: true, make NO Gemini call, store nothing
    const safetyCheck = checkSafety(message);
    if (safetyCheck.triggered) {
      return withSessionCookie(
        NextResponse.json({
          safety: true,
          reply: '',
          recommendations: [],
          personalised_by: 'rules',
        }),
        userSession
      );
    }

    // 2. Load check-in scoped strictly to authenticated session user (prevents cross-user access)
    const checkin = getCheckinById(checkinId, userSession.userId);
    if (!checkin) {
      return withSessionCookie(
        NextResponse.json({ error: 'Check-in not found' }, { status: 404 }),
        userSession
      );
    }

    const { mood, note } = checkin;
    const detectedThemes = detectThemes(note || '');

    // Dedicated deterministic priority override / concern replan path (no chat turn consumed)
    if (replan_concerns) {
      const replanResult = await recommend(
        mood,
        note,
        checkin.user_id,
        constraints,
        undefined,
        {
          manualConcerns: manual_concerns,
          priorityOverrides: priority_overrides,
        }
      );
      return withSessionCookie(
        NextResponse.json({
          safety: false,
          reply: 'Updated your concern priority order and adjusted your plan.',
          plan: replanResult.plan,
          recommendations: replanResult.recommendations,
          constraints_relaxed: replanResult.constraints_relaxed ?? false,
          personalised_by: replanResult.plan?.now?.by || 'rules',
        }),
        userSession
      );
    }

    // 3. Load user context scoped to authenticated session user
    const feedback = getLatestFeedbackPerActivity(checkin.user_id, mood);
    const sessions = getRecentSessions(checkin.user_id, 20);

    // 4. Resolve current activities
    const allActivities = getAllActivities();
    let currentActivities: Activity[] = [];

    if (current_activity_ids && Array.isArray(current_activity_ids) && current_activity_ids.length > 0) {
      currentActivities = current_activity_ids
        .map((id) => allActivities.find((a) => a.id === id))
        .filter((a): a is Activity => a !== undefined)
        .slice(0, 3);
    }

    if (currentActivities.length === 0) {
      const defaultRecs = rankActivities(mood, feedback, sessions, {
        detectedThemes,
        note,
      });
      currentActivities = defaultRecs.map((r) => r.activity);
    }

    // 5. Handle chat refinement
    const result = await handleChatRefinement({
      message,
      mood,
      note,
      themes: detectedThemes,
      currentActivities,
      history,
      feedbackMap: feedback,
      recentSessions: sessions,
    });

    if (result.safety) {
      return withSessionCookie(
        NextResponse.json({
          safety: true,
          reply: '',
          recommendations: [],
          personalised_by: 'rules',
        }),
        userSession
      );
    }

    return withSessionCookie(
      NextResponse.json({
        reply: result.reply,
        now: result.now,
        next: result.next,
        constraints_relaxed: result.constraints_relaxed,
        recommendations: result.recommendations,
        personalised_by: result.personalised_by,
        relaxation_note: result.relaxation_note,
      }),
      userSession
    );
  } catch {
    return withSessionCookie(
      NextResponse.json(
        { error: 'Internal server error processing chat adjustment' },
        { status: 500 }
      ),
      userSession
    );
  }
}
