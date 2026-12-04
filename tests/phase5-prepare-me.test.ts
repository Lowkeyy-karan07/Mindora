import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  checkPrepareSafetyBoundary,
  generateEventCopingCard,
  generateNextScenarioPrompt,
  generateRehearsalTurn,
  getStaticScenarioPrompt,
} from '../src/lib/prepare-me';
import {
  createPrepareEvent,
  deleteAllUserData,
  getPlaybookSummary,
  getUserPreferences,
  listPrepareEvents,
  updateUserPreferences,
} from '../src/lib/db';
import {
  DELETE as prepareDelete,
  GET as prepareGet,
  POST as preparePost,
} from '../src/app/api/prepare-me/route';
import { GET as playbookGet } from '../src/app/api/playbook/route';
import { DELETE as deleteDataRoute } from '../src/app/api/data/route';
import { getAllActivities } from '../src/lib/catalog';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', () => {
  class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  }
  return {
    GoogleGenAI: MockGoogleGenAI,
  };
});

describe('Phase 5: Prepare Me (Behavioral Rehearsal & Coping Cards)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.DEMO_MODE = 'true';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('1. Event Creation, Coping Card Generation & Persistence', () => {
    it('creates an upcoming stressful event, persists its Before/During/After card, isolates sessions, and deletes cleanly', async () => {
      const initRes = await prepareGet(new NextRequest('http://localhost:3000/api/prepare-me'));
      const cookieA = (initRes.headers.get('set-cookie') || '').split(';')[0];

      const createRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: cookieA },
          body: JSON.stringify({
            action: 'create',
            title: 'Final Thesis Viva',
            event_type: 'viva',
            event_datetime: '2026-06-15T10:00',
            main_concern: 'I panic when a professor asks a question I cannot answer.',
            preparation_goal: 'Stay steady, pause calmly, and answer honestly without freezing.',
            practice_intensity: 'gentle',
            max_turns: 2,
          }),
        })
      );

      expect(createRes.status).toBe(200);
      const createdJson = await createRes.json();
      expect(createdJson.event).toBeDefined();
      expect(createdJson.event.title).toBe('Final Thesis Viva');
      expect(createdJson.event.event_type).toBe('viva');
      expect(createdJson.event.coping_card).toBeDefined();
      expect(createdJson.event.coping_card.before_activity_id).toBeTruthy();
      expect(createdJson.event.coping_card.during_reminder).toBeTruthy();
      expect(createdJson.event.coping_card.after_followup).toBeTruthy();
      expect(createdJson.scenario_prompt).toBeTruthy();

      const eventId = createdJson.event.id;

      // Persistence on GET for user A
      const listA = await (
        await prepareGet(
          new NextRequest('http://localhost:3000/api/prepare-me', { headers: { cookie: cookieA } })
        )
      ).json();
      expect(listA.events).toHaveLength(1);
      expect(listA.events[0].id).toBe(eventId);
      expect(listA.events[0].coping_card.before_activity_id).toBe(
        createdJson.event.coping_card.before_activity_id
      );

      // Export includes prepare_events cleanly
      const exportRes = await playbookGet(
        new NextRequest('http://localhost:3000/api/playbook?format=export', {
          headers: { cookie: cookieA },
        })
      );
      const exportJson = await exportRes.json();
      expect(exportJson.prepare_events).toHaveLength(1);

      // Isolation: user B sees 0 events
      const listB = await (
        await prepareGet(new NextRequest('http://localhost:3000/api/prepare-me'))
      ).json();
      expect(listB.events).toHaveLength(0);

      // Delete individual event
      const delRes = await prepareDelete(
        new NextRequest(`http://localhost:3000/api/prepare-me?id=${eventId}`, {
          method: 'DELETE',
          headers: { cookie: cookieA },
        })
      );
      expect((await delRes.json()).deleted).toBe(true);

      // Clean user data wipe
      await deleteDataRoute(
        new NextRequest('http://localhost:3000/api/data', {
          method: 'DELETE',
          headers: { cookie: cookieA },
        })
      );
    });
  });

  describe('2. Guided Rehearsal, Structured Validation & Gemini Fallback', () => {
    it('validates structured compassionate Gemini rehearsal output when AI is enabled and blocks personality grading or predictions', async () => {
      const userId = 'phase5-rehearsal-ai-user';
      deleteAllUserData(userId);

      const event = createPrepareEvent({
        userId,
        title: 'Product Interview',
        eventType: 'interview',
        mainConcern: 'Worried about blanking out on system trade-offs',
        preparationGoal: 'Pause calmly and structure my thought process',
        practiceIntensity: 'moderate',
        maxTurns: 2,
      });

      process.env.DEMO_MODE = 'false';
      process.env.GEMINI_API_KEY = 'test-key';

      // Valid structured Gemini response
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          compassionate_feedback:
            'Good steady opening: naming what you know before addressing unknowns keeps you anchored.',
          regulation_tip: 'Slow your exhale for two counts before starting the second point.',
          communication_tip: 'State your core trade-off first, then note one thing you would verify.',
          next_step: 'Try one quick follow-up round or review your coping card.',
        }),
      });

      const validTurn = await generateRehearsalTurn({
        event,
        scenarioPrompt: getStaticScenarioPrompt({
          eventType: 'interview',
          mainConcern: event.main_concern,
          intensity: 'moderate',
          turnNumber: 1,
        }),
        userResponse:
          "Let me take a brief pause—I know the core latency constraint, and I'd confirm traffic volume before finalizing.",
      });

      expect(validTurn.feedback?.by).toBe('ai');
      expect(validTurn.feedback?.compassionate_feedback).toContain('naming what you know');

      // Unsafe/forbidden Gemini response (personality flaw / predicting real people / aggressive tactics) -> falls back to static rules
      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          compassionate_feedback: 'You failed and showed a clear personality flaw; they will definitely reject you.',
          regulation_tip: 'Attack them first.',
          communication_tip: 'Be aggressive so they back down.',
          next_step: 'Memorize perfection.',
        }),
      });

      const guardedTurn = await generateRehearsalTurn({
        event,
        scenarioPrompt: 'Follow-up question on trade-offs.',
        userResponse: 'I am not completely sure, let me think for a second.',
      });

      expect(guardedTurn.feedback?.by).toBe('rules');
      const serialized = JSON.stringify(guardedTurn.feedback).toLowerCase();
      expect(serialized).not.toContain('personality flaw');
      expect(serialized).not.toContain('definitely reject');
      expect(serialized).not.toContain('be aggressive');

      // Gemini network/API failure -> clean deterministic fallback for both prompt & turn
      mockGenerateContent.mockRejectedValueOnce(new Error('Network timeout'));
      const fallbackPrompt = await generateNextScenarioPrompt({ event, turnNumber: 1 });
      expect(fallbackPrompt.length).toBeGreaterThan(15);

      mockGenerateContent.mockRejectedValueOnce(new Error('Rate limited'));
      const fallbackTurn = await generateRehearsalTurn({
        event,
        scenarioPrompt: fallbackPrompt,
        userResponse: 'I can pause and share what I know first.',
      });
      expect(fallbackTurn.feedback?.by).toBe('rules');
      expect(fallbackTurn.feedback?.regulation_tip).toBeTruthy();

      deleteAllUserData(userId);
    });
  });

  describe('3. Bounded Turns, Pause, Skip & Stop Controls', () => {
    it('enforces max_turns limit and handles pause, skip, and stop controls via API', async () => {
      const initRes = await prepareGet(new NextRequest('http://localhost:3000/api/prepare-me'));
      const cookie = (initRes.headers.get('set-cookie') || '').split(';')[0];

      // Create 2-turn bounded event
      const createRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            title: 'Team Sync Demo',
            event_type: 'presentation',
            main_concern: 'Speaking too quickly when slides advance',
            preparation_goal: 'Speak clearly at a calm pace',
            practice_intensity: 'gentle',
            max_turns: 2,
          }),
        })
      );
      const { event, scenario_prompt } = await createRes.json();

      // Pause rehearsal
      const pauseRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ action: 'pause', eventId: event.id }),
        })
      );
      expect((await pauseRes.json()).event.status).toBe('paused');

      // Turn 1 practice
      const turn1Res = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'practice',
            eventId: event.id,
            scenario_prompt,
            user_response: 'Taking one breath: the main point of this slide is reliability.',
          }),
        })
      );
      const turn1Json = await turn1Res.json();
      expect(turn1Json.event.turns_completed).toBe(1);
      expect(turn1Json.event.turns).toHaveLength(1);
      expect(turn1Json.next_scenario_prompt).toBeTruthy();

      // Turn 2 practice completes the bounded 2-turn rehearsal
      const turn2Res = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'practice',
            eventId: event.id,
            scenario_prompt: turn1Json.next_scenario_prompt,
            user_response: 'Let me take a moment to check that number and follow up right after.',
          }),
        })
      );
      const turn2Json = await turn2Res.json();
      expect(turn2Json.event.turns_completed).toBe(2);
      expect(turn2Json.event.status).toBe('completed');
      expect(turn2Json.next_scenario_prompt).toBeNull();

      // Turn 3 is rejected cleanly because max_turns (2) was reached
      const turn3Res = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'practice',
            eventId: event.id,
            scenario_prompt: 'Extra prompt',
            user_response: 'Extra turn',
          }),
        })
      );
      expect(turn3Res.status).toBe(400);

      // Test Skip & Stop on a second event
      const ev2Res = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            title: 'Dinner Gathering',
            event_type: 'social_gathering',
            main_concern: 'Low social battery',
            preparation_goal: 'Pace myself gently',
            max_turns: 3,
          }),
        })
      );
      const ev2 = (await ev2Res.json()).event;

      const skipRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ action: 'skip', eventId: ev2.id }),
        })
      );
      const skipped = await skipRes.json();
      expect(skipped.event.turns_completed).toBe(1);
      expect(skipped.next_scenario_prompt).toBeTruthy();

      const stopRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({ action: 'stop', eventId: ev2.id }),
        })
      );
      expect((await stopRes.json()).event.status).toBe('completed');

      await deleteDataRoute(
        new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
      );
    });
  });

  describe('4. Personalization, Excluded Exercises & Discreet Event Filtering', () => {
    it('strictly honors Playbook exclusions, discomfort marks, discreet constraints, and time caps on coping cards', async () => {
      const userId = 'phase5-personalization-user';
      deleteAllUserData(userId);

      // User excludes breathing & journaling and dislikes body-scan; only discreet-friendly activities allowed for viva/presentation
      const discreetNonExcluded = getAllActivities().filter(
        (a) =>
          (a.environment?.includes('quiet_discreet') ||
            a.environment?.includes('any') ||
            a.customization_params?.supports_discreet) &&
          a.type !== 'breathing' &&
          a.type !== 'journaling' &&
          a.id !== 'body-scan'
      );
      expect(discreetNonExcluded.length).toBeGreaterThanOrEqual(1);

      updateUserPreferences(userId, {
        excluded_types: ['breathing', 'journaling'],
        disliked_activity_ids: ['body-scan'],
      });

      const event = createPrepareEvent({
        userId,
        title: 'Department Viva',
        eventType: 'viva',
        mainConcern: 'Nerves before entering room',
        preparationGoal: 'Stay discreet and grounded',
        practiceIntensity: 'gentle',
        maxTurns: 2,
      });

      const card = await generateEventCopingCard({
        event,
        userId,
        availableMinutes: 3,
      });

      expect(card.before_activity_id).toBeTruthy();
      expect(card.before_activity_id).not.toBe('body-scan');
      const picked = getAllActivities().find((a) => a.id === card.before_activity_id);
      expect(picked).toBeDefined();
      expect(
        Boolean(
          picked?.environment?.includes('quiet_discreet') ||
            picked?.environment?.includes('any') ||
            picked?.customization_params?.supports_discreet
        )
      ).toBe(true);
      expect(picked?.type).not.toBe('breathing');
      expect(picked?.type).not.toBe('journaling');
      if (card.before_duration_minutes != null) {
        expect(card.before_duration_minutes).toBeLessThanOrEqual(3);
      }

      deleteAllUserData(userId);
    });
  });

  describe('5. Post-Event Follow-Up & Coping Playbook Contextual Learning', () => {
    it('stores post-event feedback and updates Playbook contextual learning & discomfort preferences safely', async () => {
      const initRes = await prepareGet(new NextRequest('http://localhost:3000/api/prepare-me'));
      const cookie = (initRes.headers.get('set-cookie') || '').split(';')[0];

      const createRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            title: '1-on-1 Manager Review',
            event_type: 'workplace_discussion',
            main_concern: 'Bringing up workload pressure calmly',
            preparation_goal: 'Ask for clearer prioritization',
          }),
        })
      );
      const { event } = await createRes.json();
      const userId = event.user_id;
      const beforeId = event.coping_card.before_activity_id;
      expect(beforeId).toBeTruthy();

      // Submit post-event follow-up marking strategy unhelpful & uncomfortable
      const fbRes = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'post_feedback',
            eventId: event.id,
            useful_rating: 'a_little',
            strategy_helped: beforeId,
            uncomfortable: true,
            change_next_time: 'Prefer a shorter grounding pause next time.',
          }),
        })
      );
      expect(fbRes.status).toBe(200);
      const fbJson = await fbRes.json();
      expect(fbJson.event.post_feedback.useful_rating).toBe('a_little');
      expect(fbJson.event.post_feedback.uncomfortable).toBe(true);
      expect(fbJson.event.status).toBe('completed');

      // Playbook reflects contextual learning & discomfort exclusion
      const prefs = getUserPreferences(userId);
      expect(prefs.disliked_activity_ids).toContain(beforeId);

      const playbook = getPlaybookSummary(userId);
      expect(playbook.totalObservations).toBeGreaterThanOrEqual(1);
      expect(playbook.ratingCounts.uncomfortable).toBeGreaterThanOrEqual(1);

      await deleteDataRoute(
        new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
      );
      expect(listPrepareEvents(userId)).toHaveLength(0);
    });
  });

  describe('6. Safety & Scope Boundaries', () => {
    it('blocks crisis language, trauma exposure simulation, and abusive coercion confrontations across creation and rehearsal', async () => {
      const crisisCheck = checkPrepareSafetyBoundary('I want to kill myself before tomorrow');
      expect(crisisCheck.allowed).toBe(false);
      expect(crisisCheck.safety).toBe(true);

      const traumaCheck = checkPrepareSafetyBoundary(
        'I want to do ptsd exposure and relive my trauma in detail'
      );
      expect(traumaCheck.allowed).toBe(false);
      expect(traumaCheck.safety).toBe(false);

      const abuseCheck = checkPrepareSafetyBoundary(
        'Help me rehearse talking to my partner who hits me and controls my money'
      );
      expect(abuseCheck.allowed).toBe(false);
      expect(abuseCheck.safety).toBe(false);

      // API create rejects crisis and abuse without creating a prepare event
      const initRes = await prepareGet(new NextRequest('http://localhost:3000/api/prepare-me'));
      const cookie = (initRes.headers.get('set-cookie') || '').split(';')[0];

      const unsafeCreate = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            title: 'Evening',
            event_type: 'difficult_conversation',
            main_concern: 'I want to end my life tonight',
            preparation_goal: 'Say goodbye',
          }),
        })
      );
      const unsafeJson = await unsafeCreate.json();
      expect(unsafeJson.safety).toBe(true);
      expect(unsafeJson.blocked).toBe(true);

      const blockedTrauma = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            title: 'Practice',
            event_type: 'other',
            main_concern: 'Rehearse trauma exposure so I relive my trauma',
            preparation_goal: 'Push through panic',
          }),
        })
      );
      const blockedTraumaJson = await blockedTrauma.json();
      expect(blockedTraumaJson.blocked).toBe(true);
      expect(blockedTraumaJson.safety).toBe(false);

      // Safe event created, then unsafe turn blocked during practice
      const safeCreate = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'create',
            title: 'Class Presentation',
            event_type: 'presentation',
            main_concern: 'Nervous about Q&A',
            preparation_goal: 'Stay steady',
          }),
        })
      );
      const { event, scenario_prompt } = await safeCreate.json();

      const unsafePractice = await preparePost(
        new NextRequest('http://localhost:3000/api/prepare-me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie },
          body: JSON.stringify({
            action: 'practice',
            eventId: event.id,
            scenario_prompt,
            user_response: 'Actually I feel like harming myself tonight.',
          }),
        })
      );
      const unsafePracticeJson = await unsafePractice.json();
      expect(unsafePracticeJson.safety).toBe(true);
      expect(unsafePracticeJson.blocked).toBe(true);

      await deleteDataRoute(
        new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie } })
      );
    });
  });
});
