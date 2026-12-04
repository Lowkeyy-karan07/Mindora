export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createSession, getSessionById } from '@/lib/db';
import { getActivityById } from '@/lib/catalog';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

const sessionSchema = z.object({
  checkinId: z.string().optional().nullable(),
  activityId: z.string().min(1, 'activityId is required'),
});

export async function POST(request: Request) {
  const userSession = resolveSessionUser(request);

  try {
    const body = await request.json();
    const result = sessionSchema.safeParse(body);

    if (!result.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid session data', issues: result.error.issues },
          { status: 400 }
        ),
        userSession
      );
    }

    const { checkinId, activityId } = result.data;
    if (!getActivityById(activityId)) {
      return withSessionCookie(
        NextResponse.json({ error: 'Invalid activityId' }, { status: 400 }),
        userSession
      );
    }

    const session = createSession({ userId: userSession.userId, checkinId, activityId });

    return withSessionCookie(NextResponse.json({ session }), userSession);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    const status = msg.includes('not found') ? 404 : 500;
    return withSessionCookie(NextResponse.json({ error: msg }, { status }), userSession);
  }
}

export async function GET(request: Request) {
  const userSession = resolveSessionUser(request);

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return withSessionCookie(
        NextResponse.json({ error: 'Session ID is required' }, { status: 400 }),
        userSession
      );
    }

    const session = getSessionById(id, userSession.userId);
    if (!session) {
      return withSessionCookie(
        NextResponse.json({ error: 'Session not found' }, { status: 404 }),
        userSession
      );
    }

    const activity = getActivityById(session.activity_id);

    return withSessionCookie(
      NextResponse.json({
        session,
        activity,
      }),
      userSession
    );
  } catch (error) {
    return withSessionCookie(
      NextResponse.json(
        { error: error instanceof Error ? error.message : 'Internal Server Error' },
        { status: 500 }
      ),
      userSession
    );
  }
}
