export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { deleteAllUserData } from '@/lib/db';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

export async function DELETE(request: Request) {
  const session = resolveSessionUser(request);

  try {
    deleteAllUserData(session.userId);
    return withSessionCookie(
      NextResponse.json({
        success: true,
        message: 'All user data deleted successfully',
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
