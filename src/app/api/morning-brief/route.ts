export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';
import {
  completeRemindersByReference,
  deleteParkedThought,
  listParkedThoughts,
  updateParkedThought,
} from '@/lib/db';

const updateThoughtSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['parked', 'revisited', 'deferred', 'resolved']).optional(),
  approved_summary: z.string().trim().min(1).max(400).optional(),
  next_step: z.string().max(300).nullable().optional(),
  saved_context: z.string().max(400).nullable().optional(),
});

export async function GET(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const url = new URL(request.url);
    const includeResolved = url.searchParams.get('includeResolved') !== 'false';
    const items = listParkedThoughts(session.userId, { includeResolved });
    return withSessionCookie(NextResponse.json({ items }), session);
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

export async function PATCH(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const parsed = updateThoughtSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid morning brief update', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const { id, ...patch } = parsed.data;
    const updated = updateParkedThought(session.userId, id, patch);
    if (!updated) {
      return withSessionCookie(
        NextResponse.json({ error: 'Parked concern not found' }, { status: 404 }),
        session
      );
    }

    const remainingActive = listParkedThoughts(session.userId, { includeResolved: false }).filter(
      (p) => p.status === 'parked' || p.status === 'deferred'
    );
    if (remainingActive.length === 0) {
      const todayKey = `morning-brief-${new Date().toISOString().slice(0, 10)}`;
      completeRemindersByReference(session.userId, todayKey, ['morning_brief']);
    }

    return withSessionCookie(NextResponse.json({ item: updated }), session);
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

export async function DELETE(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return withSessionCookie(
        NextResponse.json({ error: 'id is required' }, { status: 400 }),
        session
      );
    }

    const deleted = deleteParkedThought(session.userId, id);
    if (!deleted) {
      return withSessionCookie(
        NextResponse.json({ error: 'Parked concern not found' }, { status: 404 }),
        session
      );
    }

    return withSessionCookie(NextResponse.json({ deleted: true }), session);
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
