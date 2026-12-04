export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ACTIVITY_TYPES, MOODS } from '@/types';
import { checkSafety } from '@/lib/safety';
import { createCheckin } from '@/lib/db';
import { recommend } from '@/lib/recommender';
import {
  manualConcernInputSchema,
  priorityOverrideValueSchema,
} from '@/lib/recommender/schema';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

const checkinConstraintsSchema = z.object({
  maxMinutes: z.number().min(1).max(60).optional(),
  excludeTypes: z.array(z.enum(ACTIVITY_TYPES)).optional(),
  environment: z
    .enum(['any', 'quiet_discreet', 'home_private', 'work_study', 'outdoors'])
    .optional(),
  isNighttime: z.boolean().optional(),
  discreetOnly: z.boolean().optional(),
  lowEffortOnly: z.boolean().optional(),
});

const checkinSchema = z.object({
  mood: z.enum(MOODS),
  note: z.string().max(1200).optional().nullable(),
  manual_concerns: z.array(manualConcernInputSchema).max(6).optional(),
  priority_overrides: z.record(z.string(), priorityOverrideValueSchema).optional(),
  constraints: checkinConstraintsSchema.optional(),
});

export async function POST(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const result = checkinSchema.safeParse(body);

    if (!result.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid check-in data', issues: result.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const { mood, note, manual_concerns, priority_overrides, constraints } = result.data;

    // Run checkSafety FIRST before storing or processing anything (check both note and manual concerns)
    const combinedSafetyText = [
      note || '',
      ...(manual_concerns || []).map((c) => `${c.title} ${c.description || ''}`),
    ]
      .join('\n')
      .trim();

    if (combinedSafetyText.length > 0) {
      const safetyCheck = checkSafety(combinedSafetyText);
      if (safetyCheck.triggered) {
        return withSessionCookie(NextResponse.json({ safety: true }), session);
      }
    }

    // Safety clear: store checkin and generate ordered plan scoped to verified session userId
    const checkin = createCheckin({ userId: session.userId, mood, note });
    const recResult = await recommend(
      mood,
      note,
      session.userId,
      constraints,
      undefined,
      {
        manualConcerns: manual_concerns,
        priorityOverrides: priority_overrides,
      }
    );
    const plan = recResult.plan;
    const isAiPlan = Boolean(
      plan &&
        (plan.now?.by === 'ai' ||
          plan.next.some((n) => n.by === 'ai') ||
          plan.situation_by === 'ai' ||
          plan.acknowledgement_by === 'ai')
    );

    return withSessionCookie(
      NextResponse.json({
        checkinId: checkin.id,
        plan,
        constraints_relaxed: recResult.constraints_relaxed ?? false,
        mode: isAiPlan ? 'ai' : 'rules',
        recommendations: recResult.recommendations,
        acknowledgement: recResult.acknowledgement,
        next_step: recResult.next_step,
        need: recResult.need,
        understanding: recResult.understanding,
        situation: recResult.situation,
        situation_by: recResult.situation_by,
        relevant_themes: recResult.relevant_themes,
        has_note: recResult.has_note ?? Boolean(note && note.trim().length > 0),
        note_interpreted: recResult.note_interpreted ?? Boolean(plan?.note_interpreted),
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
