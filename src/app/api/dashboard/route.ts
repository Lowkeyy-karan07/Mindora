export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/db';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

export async function GET(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const dashboardData = getDashboardData(session.userId);
    return withSessionCookie(NextResponse.json(dashboardData), session);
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
