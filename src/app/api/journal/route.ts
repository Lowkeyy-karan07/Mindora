export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { saveJournalEntry } from '@/lib/db';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

const journalSchema = z.object({
  sessionId: z.string().min(1, 'sessionId is required'),
  prompt: z.string().min(1, 'prompt is required'),
  text: z.string().min(1, 'text is required'),
});

export async function POST(request: Request) {
  const userSession = resolveSessionUser(request);

  try {
    const body = await request.json();
    const result = journalSchema.safeParse(body);

    if (!result.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid journal entry data', issues: result.error.issues },
          { status: 400 }
        ),
        userSession
      );
    }

    // Do NOT log journal text for privacy
    const { sessionId, prompt, text } = result.data;
    const journalEntry = saveJournalEntry({
      userId: userSession.userId,
      sessionId,
      prompt,
      text,
    });

    return withSessionCookie(NextResponse.json({ journalEntry }), userSession);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Internal Server Error';
    const status = msg.includes('not found') ? 404 : 500;
    return withSessionCookie(NextResponse.json({ error: msg }, { status }), userSession);
  }
}
