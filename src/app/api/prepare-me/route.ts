export const runtime = 'nodejs';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveSessionUser, withSessionCookie } from '@/lib/auth/session';
import {
  completeRemindersByReference,
  completeSession,
  createCheckin,
  createPrepareEvent,
  createSession,
  deletePrepareEvent,
  getPrepareEventById,
  listPrepareEvents,
  saveFeedback,
  syncUserReminders,
  updatePrepareEvent,
  updateUserPreferences,
  getUserPreferences,
} from '@/lib/db';
import {
  checkPrepareSafetyBoundary,
  generateEventCopingCard,
  generateNextScenarioPrompt,
  generateRehearsalTurn,
  mapEventTypeToTheme,
} from '@/lib/prepare-me';
import { PREPARE_EVENT_TYPES, RATINGS } from '@/types';
import { getAllActivities } from '@/lib/catalog';

const preparePostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create'),
    title: z.string().trim().min(1, 'Event title is required').max(120),
    event_type: z.enum(PREPARE_EVENT_TYPES),
    event_datetime: z.string().max(64).nullable().optional(),
    main_concern: z.string().trim().min(1, 'Main concern is required').max(500),
    preparation_goal: z.string().trim().min(1, 'Preparation goal is required').max(300),
    practice_intensity: z.enum(['gentle', 'moderate']).optional().default('gentle'),
    max_turns: z.number().int().min(1).max(3).optional().default(2),
    available_minutes: z.number().int().min(1).max(30).optional(),
  }),
  z.object({
    action: z.literal('practice'),
    eventId: z.string().min(1),
    scenario_prompt: z.string().trim().min(1).max(400),
    user_response: z.string().trim().min(1, 'Please enter a practice response').max(800),
    available_minutes: z.number().int().min(1).max(30).optional(),
  }),
  z.object({
    action: z.literal('generate_card'),
    eventId: z.string().min(1),
    available_minutes: z.number().int().min(1).max(30).optional(),
  }),
  z.object({
    action: z.literal('pause'),
    eventId: z.string().min(1),
  }),
  z.object({
    action: z.literal('skip'),
    eventId: z.string().min(1),
  }),
  z.object({
    action: z.literal('stop'),
    eventId: z.string().min(1),
  }),
  z.object({
    action: z.literal('post_feedback'),
    eventId: z.string().min(1),
    useful_rating: z.enum(RATINGS),
    strategy_helped: z.string().max(120).nullable().optional(),
    uncomfortable: z.boolean().optional(),
    change_next_time: z.string().max(300).nullable().optional(),
  }),
]);

export async function GET(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const events = listPrepareEvents(session.userId);
    return withSessionCookie(NextResponse.json({ events }), session);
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

export async function POST(request: Request) {
  const session = resolveSessionUser(request);

  try {
    const body = await request.json();
    const parsed = preparePostSchema.safeParse(body);
    if (!parsed.success) {
      return withSessionCookie(
        NextResponse.json(
          { error: 'Invalid Prepare Me request', issues: parsed.error.issues },
          { status: 400 }
        ),
        session
      );
    }

    const data = parsed.data;

    if (data.action === 'create') {
      const safetyGate = checkPrepareSafetyBoundary(
        `${data.title} ${data.main_concern} ${data.preparation_goal}`
      );
      if (!safetyGate.allowed) {
        return withSessionCookie(
          NextResponse.json({
            safety: Boolean(safetyGate.safety),
            blocked: true,
            reason: safetyGate.reason,
          }),
          session
        );
      }

      const event = createPrepareEvent({
        userId: session.userId,
        title: data.title,
        eventType: data.event_type,
        eventDatetime: data.event_datetime ?? null,
        mainConcern: data.main_concern,
        preparationGoal: data.preparation_goal,
        practiceIntensity: data.practice_intensity,
        maxTurns: data.max_turns,
      });

      // Generate initial persistent Before/During/After card cleanly alongside first rehearsal prompt
      const card = await generateEventCopingCard({
        event,
        userId: session.userId,
        availableMinutes: data.available_minutes,
      });
      const updated = updatePrepareEvent(session.userId, event.id, { coping_card: card });
      const initialPrompt = await generateNextScenarioPrompt({
        event: updated || event,
        turnNumber: 1,
      });

      if (data.event_datetime) {
        syncUserReminders(session.userId);
      }

      return withSessionCookie(
        NextResponse.json({ event: updated || event, scenario_prompt: initialPrompt }),
        session
      );
    }

    const existing = getPrepareEventById(data.eventId, session.userId);
    if (!existing) {
      return withSessionCookie(
        NextResponse.json({ error: 'Prepare event not found' }, { status: 404 }),
        session
      );
    }

    if (data.action === 'practice') {
      if (existing.turns_completed >= existing.max_turns) {
        return withSessionCookie(
          NextResponse.json(
            {
              error: 'Maximum practice turns reached for this session.',
              event: existing,
            },
            { status: 400 }
          ),
          session
        );
      }

      const turnOutcome = await generateRehearsalTurn({
        event: existing,
        scenarioPrompt: data.scenario_prompt,
        userResponse: data.user_response,
      });

      if (turnOutcome.safety || turnOutcome.blockedReason) {
        return withSessionCookie(
          NextResponse.json({
            safety: Boolean(turnOutcome.safety),
            blocked: true,
            reason: turnOutcome.blockedReason,
          }),
          session
        );
      }

      const fb = turnOutcome.feedback!;
      const nextTurns = [...existing.turns, fb];
      const nextCount = existing.turns_completed + 1;
      const reachedEnd = nextCount >= existing.max_turns;

      const card =
        existing.coping_card ||
        (await generateEventCopingCard({
          event: existing,
          userId: session.userId,
          availableMinutes: data.available_minutes,
        }));

      const updated = updatePrepareEvent(session.userId, existing.id, {
        turns: nextTurns,
        turns_completed: nextCount,
        coping_card: card,
        status: reachedEnd ? 'completed' : 'upcoming',
      });

      const nextPrompt = !reachedEnd
        ? await generateNextScenarioPrompt({
            event: updated || existing,
            turnNumber: nextCount + 1,
          })
        : null;

      return withSessionCookie(
        NextResponse.json({
          event: updated,
          feedback: fb,
          next_scenario_prompt: nextPrompt,
        }),
        session
      );
    }

    if (data.action === 'generate_card') {
      const card = await generateEventCopingCard({
        event: existing,
        userId: session.userId,
        availableMinutes: data.available_minutes,
      });
      const updated = updatePrepareEvent(session.userId, existing.id, { coping_card: card });
      return withSessionCookie(NextResponse.json({ event: updated }), session);
    }

    if (data.action === 'pause') {
      const updated = updatePrepareEvent(session.userId, existing.id, { status: 'paused' });
      return withSessionCookie(NextResponse.json({ event: updated }), session);
    }

    if (data.action === 'skip') {
      const nextCompleted = Math.min(existing.max_turns, existing.turns_completed + 1);
      const reachedEnd = nextCompleted >= existing.max_turns;
      const updated = updatePrepareEvent(session.userId, existing.id, {
        turns_completed: nextCompleted,
        status: reachedEnd ? 'completed' : existing.status,
      });
      const nextPrompt = !reachedEnd
        ? await generateNextScenarioPrompt({
            event: updated || existing,
            turnNumber: nextCompleted + 1,
          })
        : null;
      return withSessionCookie(
        NextResponse.json({ event: updated, next_scenario_prompt: nextPrompt }),
        session
      );
    }

    if (data.action === 'stop') {
      const updated = updatePrepareEvent(session.userId, existing.id, { status: 'completed' });
      return withSessionCookie(NextResponse.json({ event: updated }), session);
    }

    // action === 'post_feedback'
    const safetyFb = checkPrepareSafetyBoundary(
      `${data.strategy_helped || ''} ${data.change_next_time || ''}`
    );
    if (!safetyFb.allowed && safetyFb.safety) {
      return withSessionCookie(
        NextResponse.json({ safety: true, blocked: true, reason: safetyFb.reason }),
        session
      );
    }

    const postFeedback = {
      useful_rating: data.useful_rating,
      strategy_helped: data.strategy_helped ?? null,
      uncomfortable: Boolean(data.uncomfortable),
      change_next_time: data.change_next_time ?? null,
      submitted_at: new Date().toISOString(),
    };

    const updated = updatePrepareEvent(session.userId, existing.id, {
      post_feedback: postFeedback,
      status: 'completed',
    });

    // Update Personal Coping Playbook contextual learning ONCE per event (prevent duplicate outcome inflation)
    const allActs = getAllActivities();
    const matchedStrategyAct =
      (data.strategy_helped &&
        allActs.find(
          (a) =>
            a.id === data.strategy_helped ||
            a.title.toLowerCase() === data.strategy_helped!.trim().toLowerCase()
        )) ||
      (existing.coping_card?.before_activity_id
        ? allActs.find((a) => a.id === existing.coping_card!.before_activity_id)
        : undefined);

    if (matchedStrategyAct && !existing.post_feedback) {
      const eventTheme = mapEventTypeToTheme(existing.event_type);
      const chk = createCheckin({
        userId: session.userId,
        mood: 'Anxious',
        note: `${eventTheme}: ${existing.title}`.slice(0, 300),
      });
      const sess = createSession({
        userId: session.userId,
        checkinId: chk.id,
        activityId: matchedStrategyAct.id,
      });
      completeSession(sess.id, session.userId);
      saveFeedback({
        userId: session.userId,
        sessionId: sess.id,
        rating: data.useful_rating,
        uncomfortable: Boolean(data.uncomfortable),
        helpedConcern: existing.title,
        theme: eventTheme,
      });

      if (data.uncomfortable) {
        const prefs = getUserPreferences(session.userId);
        if (!prefs.disliked_activity_ids.includes(matchedStrategyAct.id)) {
          updateUserPreferences(session.userId, {
            disliked_activity_ids: [...prefs.disliked_activity_ids, matchedStrategyAct.id],
          });
        }
      }
    }

    completeRemindersByReference(session.userId, existing.id);

    return withSessionCookie(NextResponse.json({ event: updated }), session);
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

    const deleted = deletePrepareEvent(session.userId, id);
    if (!deleted) {
      return withSessionCookie(
        NextResponse.json({ error: 'Prepare event not found' }, { status: 404 }),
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
