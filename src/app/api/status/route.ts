export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { getAiTelemetry } from '@/lib/ai/gemini';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';

export async function GET(request: Request) {
  const session = resolveSessionUser(request);
  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;

  const mode = !isDemoMode && Boolean(apiKey && apiKey.trim().length > 0) ? 'ai' : 'rules';
  const telemetry = getAiTelemetry();

  return withSessionCookie(
    NextResponse.json({
      mode,
      last_ai_call: telemetry.last_ai_call,
      note_sent: telemetry.note_sent,
    }),
    session
  );
}
