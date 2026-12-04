import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as checkinPost } from '../src/app/api/checkin/route';
import { POST as sessionPost } from '../src/app/api/session/route';
import { POST as completeSessionPost } from '../src/app/api/session/complete/route';
import { POST as feedbackPost } from '../src/app/api/feedback/route';
import { POST as journalPost } from '../src/app/api/journal/route';
import { POST as clarityPost } from '../src/app/api/thought-clarity/route';
import {
  PATCH as nightPatch,
  POST as nightPost,
} from '../src/app/api/night-mode/route';
import {
  GET as morningGet,
  PATCH as morningPatch,
} from '../src/app/api/morning-brief/route';
import {
  GET as prepareGet,
  POST as preparePost,
} from '../src/app/api/prepare-me/route';
import { GET as playbookGet } from '../src/app/api/playbook/route';
import {
  DELETE as remindersDelete,
  GET as remindersGet,
  PATCH as remindersPatch,
  POST as remindersPost,
} from '../src/app/api/reminders/route';
import { GET as dashboardGet } from '../src/app/api/dashboard/route';
import { DELETE as dataDelete } from '../src/app/api/data/route';

async function initSessionCookie(): Promise<string> {
  const res = await remindersGet(new NextRequest('http://localhost:3000/api/reminders'));
  return (res.headers.get('set-cookie') || '').split(';')[0];
}

describe('Phase 6: Unified Product Experience Integration Journeys', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    process.env.DEMO_MODE = 'true';
    process.env.GEMINI_API_KEY = '';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('1 & 2. Multiple concerns -> personalized exercise -> uncomfortable feedback changes future recommendations', async () => {
    const cookie = await initSessionCookie();

    // Multi-concern check-in under rules-only operation
    const chkRes = await checkinPost(
      new NextRequest('http://localhost:3000/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          mood: 'Anxious',
          note: 'I have an exam tomorrow, slept badly, and argued with my friend.',
        }),
      })
    );
    expect(chkRes.status).toBe(200);
    const chkData = await chkRes.json();
    expect(chkData.plan?.now?.activity?.id).toBeTruthy();
    expect(chkData.plan?.understanding?.concerns?.length).toBeGreaterThanOrEqual(2);
    const firstNowId = chkData.plan.now.activity.id;

    // Start & complete the recommended Right Now activity
    const sessRes = await sessionPost(
      new NextRequest('http://localhost:3000/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ checkinId: chkData.checkinId, activityId: firstNowId }),
      })
    );
    const sessId = (await sessRes.json()).session.id;

    await completeSessionPost(
      new NextRequest('http://localhost:3000/api/session/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ sessionId: sessId }),
      })
    );

    // Record uncomfortable feedback + delayed opt-in follow-up
    const fbRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          sessionId: sessId,
          rating: 'no',
          uncomfortable: true,
          distressBefore: 7,
          distressAfter: 6,
          scheduleFollowup: true,
          delayMinutes: 15,
        }),
      })
    );
    const fbJson = await fbRes.json();
    expect(fbJson.duplicate).toBe(false);
    expect(fbJson.pendingFollowup?.session_id).toBe(sessId);

    // Duplicate feedback submission on same session does NOT inflate Playbook counts
    const dupFbRes = await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ sessionId: sessId, rating: 'yes' }),
      })
    );
    expect((await dupFbRes.json()).duplicate).toBe(true);

    // Subsequent check-in respects learned dislike/uncomfortable flag and selects a different Now activity
    const chkRes2 = await checkinPost(
      new NextRequest('http://localhost:3000/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          mood: 'Anxious',
          note: 'Still stressed about the exam tomorrow.',
        }),
      })
    );
    const chkData2 = await chkRes2.json();
    expect(chkData2.plan?.now?.activity?.id).not.toBe(firstNowId);

    // Delayed exercise reminder appears cleanly in unified reminders
    const remPayload = await (
      await remindersGet(
        new NextRequest('http://localhost:3000/api/reminders', { headers: { cookie } })
      )
    ).json();
    expect(
      remPayload.reminders.some(
        (r: { kind: string; reference_id: string }) =>
          r.kind === 'exercise_followup' && r.reference_id === sessId
      )
    ).toBe(true);

    await dataDelete(
      new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
    );
  });

  it('3 & 7. Thought Clarity & Just Listen feed the single unified Playbook in rules-only operation', async () => {
    const cookie = await initSessionCookie();

    const clarityRes = await clarityPost(
      new NextRequest('http://localhost:3000/api/thought-clarity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          thought: 'My friend has not replied since yesterday and I am assuming the worst.',
          mode: 'just_listen',
          includeNextStep: false,
          turnCount: 1,
        }),
      })
    );
    const clarityData = await clarityRes.json();
    expect(clarityData.mode).toBe('just_listen');
    expect(clarityData.by).toBe('rules');

    // Save into existing journaling session + Playbook feedback
    const sessId = (
      await (
        await sessionPost(
          new NextRequest('http://localhost:3000/api/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', cookie },
            body: JSON.stringify({ activityId: 'separate-facts-feelings' }),
          })
        )
      ).json()
    ).session.id;

    await journalPost(
      new NextRequest('http://localhost:3000/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          sessionId: sessId,
          prompt: 'Just Listen reflection',
          text: clarityData.observation,
        }),
      })
    );

    await completeSessionPost(
      new NextRequest('http://localhost:3000/api/session/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ sessionId: sessId }),
      })
    );

    await feedbackPost(
      new NextRequest('http://localhost:3000/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ sessionId: sessId, rating: 'yes', theme: 'relationships' }),
      })
    );

    // Unified Playbook reflects this single observation cleanly
    const pb = await (
      await playbookGet(
        new NextRequest('http://localhost:3000/api/playbook', { headers: { cookie } })
      )
    ).json();
    expect(pb.totalObservations).toBe(1);
    expect(pb.ratingCounts.yes).toBe(1);

    await dataDelete(
      new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
    );
  });

  it('4. Night Mode -> Morning Brief persistence & Morning Brief reminder lifecycle', async () => {
    const cookie = await initSessionCookie();

    await nightPatch(
      new NextRequest('http://localhost:3000/api/night-mode', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ sleep_start_hour: 22, sleep_end_hour: 7, night_auto_suggest: true }),
      })
    );

    const extract = await (
      await nightPost(
        new NextRequest('http://localhost:3000/api/night-mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'extract',
            concern: 'Email advisor about deadline tomorrow morning',
          }),
        })
      )
    ).json();

    const parkRes = await nightPost(
      new NextRequest('http://localhost:3000/api/night-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'park',
          raw_concern: extract.raw_concern,
          approved_summary: 'Email advisor at 9am',
          next_step: 'Draft two lines after breakfast',
        }),
      })
    );
    const parkedId = (await parkRes.json()).parked.id;

    // Morning Brief lists item and Reminders includes morning_brief
    const brief = await (
      await morningGet(
        new NextRequest('http://localhost:3000/api/morning-brief', { headers: { cookie } })
      )
    ).json();
    expect(brief.items).toHaveLength(1);

    const remBefore = await (
      await remindersGet(
        new NextRequest('http://localhost:3000/api/reminders', { headers: { cookie } })
      )
    ).json();
    expect(
      remBefore.reminders.some((r: { kind: string }) => r.kind === 'morning_brief')
    ).toBe(true);

    // Resolving last Morning Brief concern completes morning_brief reminder automatically
    await morningPatch(
      new NextRequest('http://localhost:3000/api/morning-brief', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({ id: parkedId, status: 'resolved' }),
      })
    );

    const remAfter = await (
      await remindersGet(
        new NextRequest('http://localhost:3000/api/reminders', { headers: { cookie } })
      )
    ).json();
    expect(
      remAfter.reminders.some((r: { kind: string }) => r.kind === 'morning_brief')
    ).toBe(false);

    await dataDelete(
      new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
    );
  });

  it('5 & 6. Prepare Me event -> coping card & rehearsal -> upcoming event reminder -> post-event feedback without duplicates', async () => {
    const cookie = await initSessionCookie();

    // Future event 30 minutes from now (so within 60m reminder lead window!)
    const soonIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const createRes = await preparePost(
      new NextRequest('http://localhost:3000/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'create',
          title: 'Panel Viva Defense',
          event_type: 'viva',
          event_datetime: soonIso,
          main_concern: 'Freezing when asked unexpected questions',
          preparation_goal: 'Take one steady pause before answering',
        }),
      })
    );
    const { event, scenario_prompt } = await createRes.json();
    expect(event.coping_card?.before_activity_id).toBeTruthy();

    // Rehearsal turn
    await preparePost(
      new NextRequest('http://localhost:3000/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'practice',
          eventId: event.id,
          scenario_prompt,
          user_response: 'Let me pause one second to organize my explanation clearly.',
        }),
      })
    );

    // Unified reminders has a non-sensitive due upcoming_event reminder (no raw concern leaked)
    const remPayload = await (
      await remindersGet(
        new NextRequest('http://localhost:3000/api/reminders', { headers: { cookie } })
      )
    ).json();
    const evRem = remPayload.reminders.find(
      (r: { kind: string; reference_id: string }) =>
        r.kind === 'upcoming_event' && r.reference_id === event.id
    );
    expect(evRem).toBeDefined();
    expect(evRem.is_due).toBe(true);
    expect(evRem.title).not.toContain('Freezing');

    // Post-event feedback adds ONCE to unified Playbook & completes event reminders
    await preparePost(
      new NextRequest('http://localhost:3000/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'post_feedback',
          eventId: event.id,
          useful_rating: 'yes',
          uncomfortable: false,
        }),
      })
    );
    // Second edit to post-event reflection should NOT duplicate Playbook observation!
    await preparePost(
      new NextRequest('http://localhost:3000/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          action: 'post_feedback',
          eventId: event.id,
          useful_rating: 'yes',
          change_next_time: 'Updated note',
        }),
      })
    );

    const pb = await (
      await playbookGet(
        new NextRequest('http://localhost:3000/api/playbook', { headers: { cookie } })
      )
    ).json();
    expect(pb.totalObservations).toBe(1);

    await dataDelete(
      new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
    );
  });

  it('8 & 9. Reminder configuration (enable/disable, times, postpone, dismiss, delete) & complete user data deletion', async () => {
    const cookie = await initSessionCookie();

    // Configure reminder times & create custom reminder
    const cfgRes = await remindersPatch(
      new NextRequest('http://localhost:3000/api/reminders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie },
        body: JSON.stringify({
          reminders_enabled: true,
          morning_brief_hour: 9,
          event_reminder_minutes_before: 120,
          followup_opt_in: true,
          followup_delay_minutes: 20,
        }),
      })
    );
    const cfgJson = await cfgRes.json();
    expect(cfgJson.preferences.morning_brief_hour).toBe(9);
    expect(cfgJson.preferences.event_reminder_minutes_before).toBe(120);

    // Create reminder -> postpone -> dismiss -> create another -> delete
    const createdPayload = await (
      await remindersPost(
        new NextRequest('http://localhost:3000/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            kind: 'morning_brief',
            title: 'Check Morning Brief',
            action_href: '/morning-brief',
            due_at: new Date().toISOString(),
          }),
        })
      )
    ).json();
    const rem1Id = createdPayload.reminders[0].id;
    const initialDueMs = new Date(createdPayload.reminders[0].due_at).getTime();

    const postponedPayload = await (
      await remindersPost(
        new NextRequest('http://localhost:3000/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ action: 'postpone', reminderId: rem1Id, minutes: 30 }),
        })
      )
    ).json();
    expect(postponedPayload.reminders[0].postponed_count).toBe(1);
    expect(new Date(postponedPayload.reminders[0].due_at).getTime()).toBeGreaterThan(initialDueMs);

    const dismissedPayload = await (
      await remindersPost(
        new NextRequest('http://localhost:3000/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ action: 'dismiss', reminderId: rem1Id }),
        })
      )
    ).json();
    expect(dismissedPayload.reminders).toHaveLength(0);

    // Delete pending reminder
    const created2 = await (
      await remindersPost(
        new NextRequest('http://localhost:3000/api/reminders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            kind: 'exercise_followup',
            title: 'Check back on practice',
            action_href: '/playbook',
            due_at: new Date().toISOString(),
          }),
        })
      )
    ).json();
    const delPayload = await (
      await remindersDelete(
        new NextRequest(`http://localhost:3000/api/reminders?id=${created2.reminders[0].id}`, {
          method: 'DELETE',
          headers: { cookie },
        })
      )
    ).json();
    expect(delPayload.deleted).toBe(true);
    expect(delPayload.reminders).toHaveLength(0);

    // Disable reminders master toggle hides reminders cleanly
    const disabledJson = await (
      await remindersPatch(
        new NextRequest('http://localhost:3000/api/reminders', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ reminders_enabled: false }),
        })
      )
    ).json();
    expect(disabledJson.preferences.reminders_enabled).toBe(false);
    expect(disabledJson.reminders).toHaveLength(0);

    // Full user data deletion clears everything across dashboard, playbook, prepare_events, reminders
    await dataDelete(
      new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
    );
    const dash = await (
      await dashboardGet(
        new NextRequest('http://localhost:3000/api/dashboard', { headers: { cookie } })
      )
    ).json();
    expect(dash.stats.totalSessions).toBe(0);
    expect((await prepareGet(new NextRequest('http://localhost:3000/api/prepare-me', { headers: { cookie } })).then((r) => r.json())).events).toHaveLength(0);
  });
});
