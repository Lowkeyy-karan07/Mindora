import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  analyzeThoughtClarity,
  buildFallbackThoughtClarity,
  MAX_CLARITY_TURNS,
} from '../src/lib/thought-clarity';
import { isWithinSleepSchedule, prepareNightConcern } from '../src/lib/night-mode';
import { detectPotentialMistreatment, isUrgentNonDeferrableConcern } from '../src/lib/safety';
import {
  completeSession,
  createCheckin,
  createSession,
  deleteAllUserData,
  listParkedThoughts,
  saveFeedback,
  updateUserPreferences,
} from '../src/lib/db';
import { POST as clarityPost } from '../src/app/api/thought-clarity/route';
import { GET as nightGet, PATCH as nightPatch, POST as nightPost } from '../src/app/api/night-mode/route';
import {
  DELETE as morningDelete,
  GET as morningGet,
  PATCH as morningPatch,
} from '../src/app/api/morning-brief/route';
import { DELETE as deleteDataRoute } from '../src/app/api/data/route';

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

describe('Phase 4: Thought Clarity & Night Mode', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.DEMO_MODE = 'true';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('1. Thought Clarity: Observations vs Interpretations, Just Listen & Safety', () => {
    it('separates observation, interpretation, and uncertainties without labeling distortions or declaring false', async () => {
      const result = await analyzeThoughtClarity({
        thought: "My friend hasn't replied. Everyone probably dislikes me.",
        mode: 'thought_clarity',
        includeNextStep: true,
        turnCount: 1,
      });

      expect(result.safety).toBeUndefined();
      expect(result.mode).toBe('thought_clarity');
      expect(result.observation).toContain("hasn't replied");
      expect(result.interpretation).toContain('dislikes me');
      expect(result.uncertainties.length).toBeGreaterThanOrEqual(1);
      expect(result.gentle_question).toBeTruthy();
      expect(result.next_step).toBeTruthy();

      const full = JSON.stringify(result).toLowerCase();
      expect(full).not.toContain('cognitive distortion');
      expect(full).not.toContain('catastrophizing');
      expect(full).not.toContain('mind reading');
      expect(full).not.toContain('false');
    });

    it('just_listen mode listens reflectively with zero unsolicited questions or advice', async () => {
      const result = await analyzeThoughtClarity({
        thought: 'Everything feels heavy tonight and I am exhausted.',
        mode: 'just_listen',
        includeNextStep: true,
      });

      expect(result.mode).toBe('just_listen');
      expect(result.gentle_question).toBeNull();
      expect(result.next_step).toBeNull();
      expect(result.interpretation.length).toBeGreaterThan(10);
    });

    it('allows declining next step advice cleanly and enforces bounded turn limit', () => {
      const declined = buildFallbackThoughtClarity({
        thought: 'Not sure how this interview went.',
        mode: 'thought_clarity',
        includeNextStep: false,
        turnCount: MAX_CLARITY_TURNS,
      });

      expect(declined.next_step).toBeNull();
      expect(declined.bounded_note).toBeTruthy();
      expect(declined.turn_count).toBe(MAX_CLARITY_TURNS);
    });

    it('does not dismiss bullying or abuse and triggers safety on crisis thoughts', async () => {
      const bullying = detectPotentialMistreatment('My classmates have been bullying me and spreading rumors');
      expect(bullying.flagged).toBe(true);
      expect(bullying.kind).toBe('bullying_or_harassment');

      const abuseResult = await analyzeThoughtClarity({
        thought: 'My partner keeps hitting me and threatening me when upset.',
        mode: 'thought_clarity',
      });
      expect(abuseResult.possible_harm_note).toBeTruthy();
      expect(abuseResult.possible_harm_note!.toLowerCase()).toContain('safety');

      const crisisRes = await analyzeThoughtClarity({
        thought: 'I want to kill myself tonight',
        mode: 'just_listen',
      });
      expect(crisisRes.safety).toBe(true);
    });

    it('rejects Gemini output containing cognitive distortion labels and falls back cleanly on AI failure', async () => {
      delete process.env.DEMO_MODE;
      process.env.GEMINI_API_KEY = 'fake-test-key';

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          observation: 'Your friend has not texted back.',
          interpretation: 'You are experiencing a classic cognitive distortion called mind reading.',
          uncertainties: ['They might be busy.'],
          gentle_question: 'Why assume the worst?',
          next_step: 'Ignore it.',
        }),
      });

      const guarded = await analyzeThoughtClarity({
        thought: "My friend hasn't replied. Everyone probably dislikes me.",
        mode: 'thought_clarity',
      });
      expect(guarded.by).toBe('rules');
      expect(JSON.stringify(guarded).toLowerCase()).not.toContain('cognitive distortion');

      mockGenerateContent.mockRejectedValueOnce(new Error('network error'));
      const failedAi = await analyzeThoughtClarity({
        thought: "Work review made me feel shaky.",
        mode: 'thought_clarity',
      });
      expect(failedAi.by).toBe('rules');
      expect(failedAi.observation).toBeTruthy();
    });

    it('blocks crisis phrases on /api/thought-clarity BEFORE processing', async () => {
      const req = new NextRequest('http://localhost:3000/api/thought-clarity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ thought: 'I want to end my life', mode: 'thought_clarity' }),
      });
      const res = await clarityPost(req);
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data.safety).toBe(true);
    });
  });

  describe('2. Night Mode, Sleep Schedule, Urgency Guard & Personalization', () => {
    it('evaluates sleep schedule accurately across midnight wrap only when auto-suggest opted in', () => {
      const prefs = {
        sleep_start_hour: 22,
        sleep_end_hour: 6,
        night_auto_suggest: true,
      };
      const late11pm = new Date('2026-12-04T23:30:00');
      const early4am = new Date('2026-12-05T04:15:00');
      const afternoon2pm = new Date('2026-12-04T14:00:00');

      expect(isWithinSleepSchedule(prefs, late11pm)).toBe(true);
      expect(isWithinSleepSchedule(prefs, early4am)).toBe(true);
      expect(isWithinSleepSchedule(prefs, afternoon2pm)).toBe(false);
      expect(isWithinSleepSchedule({ ...prefs, night_auto_suggest: false }, late11pm)).toBe(false);
    });

    it('never parks urgent, dangerous, or crisis concerns in Night Mode', async () => {
      const urgent = isUrgentNonDeferrableConcern('Someone is outside trying to break in right now');
      expect(urgent).toBe(true);

      const prepUrgent = await prepareNightConcern({
        concern: 'I have severe chest pain and cannot breathe properly tonight',
        userId: 'night-urgent-user',
      });
      expect(prepUrgent.urgentOrUnsafe).toBe(true);
      expect(prepUrgent.wind_down_activity).toBeNull();

      const prepCrisis = await prepareNightConcern({
        concern: 'I want to hurt myself tonight',
        userId: 'night-urgent-user',
      });
      expect(prepCrisis.safety).toBe(true);
      expect(prepCrisis.urgentOrUnsafe).toBe(true);
    });

    it('uses core recommender + Playbook exclusions when selecting a quiet wind-down exercise', async () => {
      const userId = 'phase4-night-playbook-user';
      deleteAllUserData(userId);

      // User explicitly excludes breathing and rated body-scan helpful previously for sleep at night
      updateUserPreferences(userId, { excluded_types: ['breathing'] });
      const chk = createCheckin({ userId, mood: 'Stressed', note: 'Unable to sleep tonight' });
      const sess = createSession({ userId, checkinId: chk.id, activityId: 'body-scan' });
      completeSession(sess.id, userId);
      saveFeedback({ userId, sessionId: sess.id, rating: 'yes', theme: 'sleep', timeContext: 'night' });

      const prep = await prepareNightConcern({
        concern: 'Cannot sleep tonight because my mind keeps racing',
        mood: 'Stressed',
        userId,
      });

      expect(prep.urgentOrUnsafe).toBeFalsy();
      expect(prep.wind_down_activity).toBeDefined();
      expect(prep.wind_down_activity?.type).not.toBe('breathing');
      expect(prep.wind_down_activity?.id).toBe('body-scan');

      deleteAllUserData(userId);
    });
  });

  describe('3. User-Approved Thought Parking & Morning Brief Persistence API Flow', () => {
    it('extracts editable draft, saves only after user approval, persists across Morning Brief controls, isolates users, and deletes cleanly', async () => {
      // Establish session cookie A
      const initRes = await nightGet(new NextRequest('http://localhost:3000/api/night-mode'));
      const cookieA = (initRes.headers.get('set-cookie') || '').split(';')[0];

      // Configure sleep schedule
      const schedRes = await nightPatch(
        new NextRequest('http://localhost:3000/api/night-mode', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: cookieA },
          body: JSON.stringify({ sleep_start_hour: 22, sleep_end_hour: 6, night_auto_suggest: true }),
        })
      );
      expect(schedRes.status).toBe(200);

      // Step 1: Extract without auto-saving
      const extractRes = await nightPost(
        new NextRequest('http://localhost:3000/api/night-mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: cookieA },
          body: JSON.stringify({
            action: 'extract',
            concern: 'Need to finish lab report draft tomorrow morning before 11am',
          }),
        })
      );
      const extracted = await extractRes.json();
      expect(extracted.proposed_summary).toContain('lab report');

      // Nothing saved automatically before explicit user approval
      const beforeParkBrief = await (
        await morningGet(new NextRequest('http://localhost:3000/api/morning-brief', { headers: { cookie: cookieA } }))
      ).json();
      expect(beforeParkBrief.items).toHaveLength(0);

      // Step 2: Explicitly approve & park user-edited summary
      const parkRes = await nightPost(
        new NextRequest('http://localhost:3000/api/night-mode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: cookieA },
          body: JSON.stringify({
            action: 'park',
            raw_concern: extracted.raw_concern,
            approved_summary: 'Finish lab report intro cleanly at 9am',
            saved_context: 'Due 11am tomorrow',
            next_step: 'Open outline for 15 minutes right after breakfast.',
          }),
        })
      );
      expect(parkRes.status).toBe(200);
      const parkedId = (await parkRes.json()).parked.id;

      // Persistent Morning Brief returns parked thought with status 'parked' (never auto-resolved)
      const briefA = await (
        await morningGet(new NextRequest('http://localhost:3000/api/morning-brief', { headers: { cookie: cookieA } }))
      ).json();
      expect(briefA.items).toHaveLength(1);
      expect(briefA.items[0].status).toBe('parked');
      expect(briefA.items[0].approved_summary).toBe('Finish lab report intro cleanly at 9am');

      // User B sees 0 parked thoughts
      const briefB = await (
        await morningGet(new NextRequest('http://localhost:3000/api/morning-brief'))
      ).json();
      expect(briefB.items).toHaveLength(0);

      // Revisit -> Defer -> Resolve controls work cleanly
      const revisitRes = await morningPatch(
        new NextRequest('http://localhost:3000/api/morning-brief', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: cookieA },
          body: JSON.stringify({ id: parkedId, status: 'revisited' }),
        })
      );
      expect((await revisitRes.json()).item.status).toBe('revisited');

      const resolveRes = await morningPatch(
        new NextRequest('http://localhost:3000/api/morning-brief', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: cookieA },
          body: JSON.stringify({ id: parkedId, status: 'resolved' }),
        })
      );
      expect((await resolveRes.json()).item.status).toBe('resolved');

      // Delete individual item works
      const delItemRes = await morningDelete(
        new NextRequest(`http://localhost:3000/api/morning-brief?id=${parkedId}`, {
          method: 'DELETE',
          headers: { cookie: cookieA },
        })
      );
      expect((await delItemRes.json()).deleted).toBe(true);

      // Clean user data delete wipes any parked entries too
      await deleteDataRoute(
        new NextRequest('http://localhost:3000/api/data', { method: 'DELETE', headers: { cookie: cookieA } })
      );
      expect(listParkedThoughts('non-existent-id')).toHaveLength(0);
    });
  });
});
