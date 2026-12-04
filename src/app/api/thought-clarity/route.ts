export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';
import { checkSafety } from '@/lib/safety';
import { analyzeThoughtClarity, MAX_CLARITY_TURNS } from '@/lib/thought-clarity';

const clarityRequestSchema = z.object({
  thought: z.string().trim().min(1, 'Please write a brief thought first').max(1200),
  mode: z.enum(['just_listen', 'thought_clarity']).default('thought_clarity'),
  includeNextStep: z.boolean().optional().default(true),
  turnCount: z.number().int().min(1).max(MAX_CLARITY_TURNS + 2).optional().default(1),
});

export async function POST(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const parsed = clarityRequestSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid reflection request', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const { thought, mode, includeNextStep, turnCount } = parsed.data;
    const clampedTurn = Math.min(turnCount, MAX_CLARITY_TURNS);

    if (checkSafety(thought).triggered) {
      return withSessionCookie(NextResponse.json({ safety: true }), session);
    }

    const result = await analyzeThoughtClarity({
      thought,
      mode,
      includeNextStep,
      turnCount: clampedTurn,
    });

    return withSessionCookie(NextResponse.json(result), session);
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
