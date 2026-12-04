export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { completeSession } from '@/lib/db';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

const completeSessionSchema = z.object({
  sessionId: z.string().min(1, 'sessionId is required'),
});

export async function POST(request: Request) {
  const userSession = resolveSessionUser(request);

  try {
    const body = await request.json();
    const result = completeSessionSchema.safeParse(body);

    if (!result.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid complete session request', issues: result.error.issues },
          { status: 400 }
        ),
        userSession
      );
    }

    const { sessionId } = result.data;
    const session = completeSession(sessionId, userSession.userId);

    return withSessionCookie(NextResponse.json({ session }), userSession);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    const status = msg.includes('not found') ? 404 : 500;
    return withSessionCookie(NextResponse.json({ error: msg }, { status }), userSession);
  }
}
