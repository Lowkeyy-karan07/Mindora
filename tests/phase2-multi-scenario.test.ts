import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getAllActivities } from '../src/lib/catalog';
import {
  applyMultiScenarioLayer,
  buildExerciseCustomization,
  calculateConcernPriority,
  filterEligibleActivities,
  inferRulesConcerns,
  mergeAndDeduplicateConcerns,
  normalizeManualConcerns,
  recommend,
  scoreAndRankConcerns,
} from '../src/lib/recommender';
import { ScenarioConcern } from '../src/types';
import { checkSafety } from '../src/lib/safety';
import { POST as checkinPost } from '../src/app/api/checkin/route';
import { POST as chatPost } from '../src/app/api/chat/route';
import { NextRequest } from 'next/server';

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

describe('Phase 2: Multi-Scenario Personalized Recommendations', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.DEMO_MODE = 'true';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  describe('1. Extended 36-activity catalog metadata', () => {
    it('contains all 36 activities with verified Phase 2 metadata fields', () => {
      const all = getAllActivities();
      expect(all).toHaveLength(36);

      for (const act of all) {
        expect(Array.isArray(act.emotional_needs) && act.emotional_needs.length).toBeGreaterThanOrEqual(1);
        expect(['low', 'medium', 'high']).toContain(act.effort_level);
        expect(Array.isArray(act.environment) && act.environment.length).toBeGreaterThanOrEqual(1);
        expect(Array.isArray(act.safety_considerations) && act.safety_considerations.length).toBeGreaterThanOrEqual(1);
        expect(act.customization_params).toBeDefined();
        expect(act.customization_params?.duration_range).toHaveLength(2);
        expect(typeof act.source_reference).toBe('string');
        expect(act.source_reference!.length).toBeGreaterThan(10);
      }
    });
  });

  describe('2. Deterministic Priority Scoring & Provisional Missing Factors', () => {
    it('computes exact weighted priority formula when all 4 factors are known', () => {
      const priority = calculateConcernPriority({
        status: 'active',
        intensity: 8,
        urgency: 9,
        functional_impact: 7,
        persistence: 5,
      });
      // 10 * (0.35*8 + 0.30*9 + 0.25*7 + 0.10*5) = 10 * (2.8 + 2.7 + 1.75 + 0.5) = 77.5
      expect(priority.score).toBe(77.5);
      expect(priority.effective_score).toBe(77.5);
      expect(priority.is_provisional).toBe(false);
      expect(priority.missing_factors).toEqual([]);
      expect(priority.known_factor_weight).toBe(1);
    });

    it('handles missing factors provisionally without fabricating scores', () => {
      const partial = calculateConcernPriority({
        status: 'active',
        intensity: null,
        urgency: 8,
        functional_impact: null,
        persistence: null,
      });
      expect(partial.is_provisional).toBe(true);
      expect(partial.missing_factors).toEqual(['intensity', 'functional_impact', 'persistence']);
      expect(partial.known_factor_weight).toBe(0.3);
      expect(partial.score).toBe(80); // Normalized only across known weight 0.30*8 / 0.30 * 10
      expect(partial.rationale).toContain('Provisional');

      const allMissing = calculateConcernPriority({
        status: 'active',
        intensity: null,
        urgency: null,
        functional_impact: null,
        persistence: null,
      });
      expect(allMissing.score).toBeNull();
      expect(allMissing.is_provisional).toBe(true);
      expect(allMissing.missing_factors).toHaveLength(4);
      expect(allMissing.effective_score).toBe(45);
    });

    it('treats resolved & historical concerns as zero active priority', () => {
      const resolved = calculateConcernPriority({
        status: 'resolved',
        intensity: 9,
        urgency: 9,
        functional_impact: 9,
        persistence: 9,
      });
      expect(resolved.score).toBe(0);
      expect(resolved.effective_score).toBe(0);
    });

    it('applies user priority overrides cleanly while preserving uncertainty', () => {
      const concerns: ScenarioConcern[] = [
        {
          id: 'c1',
          title: 'Exam tomorrow',
          theme: 'academics',
          description: 'Exam tomorrow',
          status: 'active',
          intensity: 8,
          urgency: 9,
          functional_impact: 7,
          persistence: 6,
          needs: ['focus'],
          constraints: [],
          supporting_text: 'exam tomorrow',
          uncertainty: null,
        },
        {
          id: 'c2',
          title: 'Feeling lonely',
          theme: 'loneliness',
          description: 'Feeling lonely',
          status: 'active',
          intensity: 5,
          urgency: 3,
          functional_impact: 4,
          persistence: 5,
          needs: ['connection'],
          constraints: [],
          supporting_text: 'feel lonely',
          uncertainty: null,
        },
      ];

      const rankedDefault = scoreAndRankConcerns(concerns);
      expect(rankedDefault[0].id).toBe('c1');

      const rankedOverride = scoreAndRankConcerns(concerns, { c2: 'high', c1: 'low' });
      expect(rankedOverride[0].id).toBe('c2');
      expect(rankedOverride[0].priority?.user_override).toBe('high');
      expect(rankedOverride[0].priority?.effective_score).toBe(92);
    });
  });

  describe('3. Multi-Concern Detection, Unknown Scenarios & Deduplication', () => {
    it('extracts multiple simultaneous concerns from a complex compound note in rules mode', () => {
      const note =
        "I have an exam tomorrow, haven't slept properly, argued with my friend, and feel lonely.";
      const result = inferRulesConcerns('Anxious', note);
      const themes = result.concerns.map((c) => c.theme);

      expect(themes).toContain('academics');
      expect(themes).toContain('sleep');
      expect(themes).toContain('conflict');
      expect(themes).toContain('loneliness');
      expect(result.isNighttime).toBe(true);
      expect(result.concerns.every((c) => c.supporting_text)).toBe(true);
    });

    it('distinguishes resolved/historical concerns from active concerns', () => {
      const note =
        'I used to stress about overdue rent last month which is sorted out, but I have an urgent exam tomorrow.';
      const result = inferRulesConcerns('Anxious', note);
      const active = result.concerns.filter((c) => c.status === 'active');
      const resolved = result.concerns.filter((c) => c.status === 'resolved');

      expect(active.some((c) => c.theme === 'academics')).toBe(true);
      expect(resolved.some((c) => c.theme === 'money')).toBe(true);
    });

    it('handles unknown scenarios cleanly without fabricating category or missing factor ratings', () => {
      const result = inferRulesConcerns('Stressed', 'My pottery wheel broke right before the local showcase');
      expect(result.concerns).toHaveLength(1);
      expect(result.concerns[0].theme).toBe('unknown');
      expect(result.concerns[0].priority?.is_provisional).toBe(true);
      expect(result.concerns[0].uncertainty).toBeTruthy();
    });

    it('deduplicates near-identical concerns between inferred and manual inputs', () => {
      const inferred = inferRulesConcerns('Anxious', 'Exam tomorrow is overwhelming').concerns;
      const manual = normalizeManualConcerns([
        {
          title: 'Exam tomorrow',
          theme: 'academics',
          priority_override: 'high',
        },
      ]);
      const merged = mergeAndDeduplicateConcerns(inferred, manual);
      expect(merged.filter((c) => c.theme === 'academics')).toHaveLength(1);
      expect(merged[0].priority?.user_override).toBe('high');
    });
  });

  describe('4. Hard Constraints, Time Limits, Exclusions & Personalized Parameters', () => {
    it('enforces excludeTypes, maxMinutes, discreetOnly, and nighttime BEFORE scoring', async () => {
      const res = await recommend(
        'Anxious',
        "3am can't sleep before exam tomorrow, sitting quietly at a shared room",
        'user-test',
        {
          excludeTypes: ['breathing'],
          maxMinutes: 3,
          discreetOnly: true,
          isNighttime: true,
        }
      );

      const plan = res.plan!;
      const allChosen = [
        ...(plan.now ? [plan.now.activity] : []),
        ...plan.next.map((n) => n.activity),
      ];
      for (const act of allChosen) {
        expect(act.type).not.toBe('breathing');
        expect(act.duration_minutes).toBeLessThanOrEqual(3);
        expect(act.id).not.toBe('25-minute-focus-sprint');
        expect(
          act.customization_params?.supports_discreet || act.environment?.includes('quiet_discreet')
        ).toBe(true);
      }
      expect(plan.deferred_concerns?.some((d) => d.requires_consent === true)).toBe(true);
    });

    it('handles conflicting constraints honestly by returning fewer activities', () => {
      const filter = filterEligibleActivities(getAllActivities(), {
        excludeTypes: ['breathing', 'journaling', 'grounding', 'break'],
      });
      expect(filter.eligible).toHaveLength(0);
    });

    it('customizes exercise parameters cleanly within safe bounds', () => {
      const all = getAllActivities();
      const brainDump = all.find((a) => a.id === 'brain-dump')!;
      const examConcern: ScenarioConcern = {
        id: 'exam-1',
        title: 'Biology exam tomorrow',
        theme: 'academics',
        description: 'Exam tomorrow',
        status: 'active',
        intensity: 8,
        urgency: 9,
        functional_impact: 7,
        persistence: 4,
        needs: ['focus'],
        constraints: ['quiet_discreet'],
        supporting_text: 'exam tomorrow',
        uncertainty: null,
      };
      const custom = buildExerciseCustomization(brainDump, {
        mood: 'Anxious',
        topConcern: examConcern,
        constraints: { maxMinutes: 2, discreetOnly: true },
        isNighttime: false,
        discreetOnly: true,
      });

      expect(custom.duration_minutes).toBeLessThanOrEqual(2);
      expect(custom.discreet_mode).toBe(true);
      expect(custom.reflection_prompt).toContain('Biology exam tomorrow');
      expect(custom.contextual_example).toBeTruthy();
    });
  });

  describe('5. AI Multi-Scenario Extraction, Gemini Failure Fallback & Safety Separation', () => {
    it('supports AI multi-scenario JSON with priority scoring + falls back cleanly on Gemini error', async () => {
      delete process.env.DEMO_MODE;
      process.env.GEMINI_API_KEY = 'fake-test-key';

      const all = getAllActivities();
      const nowAct = all.find((a) => a.id === 'physiological-sigh')!;
      const next0 = all.find((a) => a.id === 'brain-dump-pick-one')!;
      const next1 = all.find((a) => a.id === 'message-one-friend')!;

      mockGenerateContent.mockResolvedValueOnce({
        text: JSON.stringify({
          understanding: {
            main_concern: 'Juggling exam pressure alongside friend tension and isolation.',
            urgency: 'high',
            time_context: 'tonight, exam tomorrow',
            is_nighttime: false,
            environment_hint: 'work_study',
            constraints: ['short on time'],
            what_not_to_suggest: [],
            need: 'focus',
            concerns: [
              {
                id: 'ai-exam',
                title: 'Exam tomorrow',
                theme: 'academics',
                description: 'Urgent preparation pressure for tomorrow exam.',
                status: 'active',
                intensity: 8,
                urgency: 9,
                functional_impact: 7,
                persistence: 5,
                needs: ['focus', 'calm'],
                constraints: [],
                supporting_text: 'exam tomorrow',
                uncertainty: null,
              },
              {
                id: 'ai-lonely',
                title: 'Feeling isolated tonight',
                theme: 'loneliness',
                description: 'Feels alone after friend conflict.',
                status: 'active',
                intensity: 6,
                urgency: 4,
                functional_impact: 5,
                persistence: null,
                needs: ['connection'],
                constraints: [],
                supporting_text: 'feel lonely',
                uncertainty: 'persistence not stated',
              },
            ],
          },
          relevant_themes: ['academics', 'loneliness'],
          acknowledgement: 'Carrying urgent exam stress while feeling disconnected weighs heavily.',
          why_this_order: 'Calming tense energy first helps you scope exam priorities and reach out.',
          situation: {
            summary: 'Managing tomorrow exam pressure alongside interpersonal hurt.',
            what_is_in_your_control: 'You can scope two exam topics and send one friendly hello.',
            action_steps: [
              { step: 'Pick 2 key exam topics', detail: 'Outline only highest-yield material first.', time: 'now' },
              { step: 'Send a brief neutral text', detail: 'Pause before conflict follow-ups tonight.', time: 'today' },
              { step: 'Rest early tonight', detail: 'Protect calm sleep before tomorrow morning.', time: 'today' },
            ],
          },
          now: {
            activity_id: nowAct.id,
            reason: 'Rapidly settles acute pre-exam stress.',
            instruction: 'Close notebooks for sixty seconds and follow two slow sighs.',
          },
          next: [
            { activity_id: next0.id, reason: 'Helps organize exam tasks cleanly.' },
            { activity_id: next1.id, reason: 'Rebuilds gentle social connection.' },
          ],
          next_step: 'Write down top two exam topics right after breathing.',
        }),
      });

      const aiRes = await recommend(
        'Anxious',
        'I have an exam tomorrow and feel lonely after a friend conflict'
      );
      expect(aiRes.plan?.now.by).toBe('ai');
      expect(aiRes.plan?.understanding?.concerns).toHaveLength(2);
      expect(aiRes.plan?.understanding?.concerns?.[0].id).toBe('ai-exam');
      expect(aiRes.plan?.understanding?.concerns?.[0].priority?.score).toBe(77.5);
      expect(aiRes.plan?.understanding?.concerns?.[1].priority?.is_provisional).toBe(true);

      // Now simulate Gemini failure -> falls back deterministically via shared multi-scenario pipeline
      mockGenerateContent.mockRejectedValueOnce(new Error('network failure'));
      const fallbackRes = await recommend(
        'Anxious',
        "I have an exam tomorrow, haven't slept properly, argued with my friend, and feel lonely"
      );
      expect(fallbackRes.plan?.now.by).toBe('rules');
      expect(fallbackRes.plan?.understanding?.concerns?.length).toBeGreaterThanOrEqual(3);
      expect(fallbackRes.plan?.next.length).toBeGreaterThanOrEqual(1);
    });

    it('keeps crisis handling strictly separated from priority scoring', () => {
      const safety = checkSafety('I want to kill myself tonight because of my exam');
      expect(safety.triggered).toBe(true);
      expect(safety.tier).toBe('crisis');

      // Priority formula alone never returns crisis flags and applyMultiScenarioLayer stays non-clinical
      const base = applyMultiScenarioLayer({
        plan: {
          acknowledgement: 'Quiet reflection.',
          why_this_order: 'Calm first.',
          situation: {
            summary: 'General strain',
            what_is_in_your_control: 'One small pause',
            action_steps: [
              { step: 'Pause quietly', detail: 'Rest one minute.', time: 'now' },
              { step: 'Rest', detail: 'Take a break.', time: 'today' },
              { step: 'Reflect', detail: 'Check in tomorrow.', time: 'this_week' },
            ],
          },
          now: {
            activity: getAllActivities()[0],
            reason: 'Calm breath.',
            instruction: 'Breathe slowly.',
            by: 'rules',
          },
          next: [],
          later: {
            action_steps: [
              { step: 'Pause quietly', detail: 'Rest one minute.', time: 'now' },
              { step: 'Rest', detail: 'Take a break.', time: 'today' },
              { step: 'Reflect', detail: 'Check in tomorrow.', time: 'this_week' },
            ],
            next_step: 'Pause quietly.',
            by: 'rules',
          },
        },
        mood: 'Stressed',
        manualConcerns: [{ title: 'Unknown family stress', theme: 'unknown', priority_override: 'high' }],
      });
      expect(base.understanding?.concerns?.[0].priority?.user_override).toBe('high');
    });
  });

  describe('6. API Route Integration (/api/checkin & /api/chat priority override)', () => {
    it('accepts longer note + manual_concerns + constraints on /api/checkin and supports replanning on /api/chat', async () => {
      const longNote =
        'I have an exam tomorrow and feel overwhelmed about studying, ' +
        'plus I argued with my friend tonight and feel lonely. '.repeat(6);

      const checkinReq = new NextRequest('http://localhost:3000/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood: 'Anxious',
          note: longNote,
          manual_concerns: [
            { title: 'Worried about noisy dorm', theme: 'unknown', priority_override: 'medium' },
          ],
          constraints: { maxMinutes: 4, excludeTypes: ['breathing'] },
        }),
      });

      const checkinRes = await checkinPost(checkinReq);
      expect(checkinRes.status).toBe(200);
      const setCookie = checkinRes.headers.get('set-cookie');
      const cookiePair = setCookie ? setCookie.split(';')[0] : '';
      const data = await checkinRes.json();

      expect(data.safety).toBeUndefined();
      expect(data.plan.understanding.concerns.length).toBeGreaterThanOrEqual(3);
      expect(data.plan.now.activity.type).not.toBe('breathing');
      expect(data.plan.now.activity.duration_minutes).toBeLessThanOrEqual(4);

      const firstConcernId = data.plan.understanding.concerns[1]?.id || data.plan.understanding.concerns[0].id;
      const chatReq = new NextRequest('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(cookiePair ? { cookie: cookiePair } : {}),
        },
        body: JSON.stringify({
          checkinId: data.checkinId,
          message: 'Prioritize this concern higher',
          replan_concerns: true,
          priority_overrides: { [firstConcernId]: 'high' },
          constraints: { maxMinutes: 4, excludeTypes: ['breathing'] },
        }),
      });

      const chatRes = await chatPost(chatReq);
      expect(chatRes.status).toBe(200);
      const chatData = await chatRes.json();
      expect(chatData.plan.understanding.concerns[0].id).toBe(firstConcernId);
      expect(chatData.plan.understanding.concerns[0].priority.user_override).toBe('high');
      expect(chatData.plan.now.activity.type).not.toBe('breathing');
    });

    it('triggers safety gate BEFORE storing or scoring if manual_concerns contain crisis phrase', async () => {
      const crisisReq = new NextRequest('http://localhost:3000/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood: 'Sad',
          manual_concerns: [{ title: 'I want to end my life' }],
        }),
      });
      const res = await checkinPost(crisisReq);
      const body = await res.json();
      expect(res.status).toBe(200);
      expect(body.safety).toBe(true);
    });
  });
});
