import {
  ManualConcernInput,
  Mood,
  PriorityOverrideValue,
  Recommendation,
  RecommendationResult,
  WellbeingPlan,
} from '@/types';
import { scoreCandidates } from './rules';
import { FeedbackSummaryItem, getAiPlan } from './ai';
import {
  getActivityCompletionCounts,
  getFeedbackObservations,
  getLatestFeedbackPerActivity,
  getRecentSessions,
  getUserPreferences,
} from '../db';
import { checkSafety } from '../safety';
import { detectThemes } from './themes';
import { buildPools, buildRulesPlan, PoolConstraints } from './plan';
import { getFallbackSuggestions } from './fallbackSuggestions';
import { applyMultiScenarioLayer } from './multiScenario';

export * from './rules';
export * from './ai';
export * from './themes';
export * from './fallbackTemplates';
export * from './plan';
export * from './priority';
export * from './schema';
export * from './multiScenario';

function createPlanRecommendationResult(
  mood: Mood,
  plan: WellbeingPlan,
  constraints_relaxed: boolean,
  has_note: boolean
): RecommendationResult & Recommendation[] {
  const recommendations: Recommendation[] = [
    ...(plan.now
      ? [
          {
            activity: plan.now.activity,
            reason: plan.now.reason,
            personalised_by: plan.now.by,
          },
        ]
      : []),
    ...plan.next.map((item) => ({
      activity: item.activity,
      reason: item.reason,
      personalised_by: item.by,
    })),
  ];

  return Object.assign([...recommendations], {
    plan,
    constraints_relaxed,
    acknowledgement: plan.acknowledgement,
    recommendations,
    next_step: plan.later.next_step,
    need: plan.understanding?.need,
    understanding: plan.understanding,
    situation: plan.situation,
    situation_by: plan.situation_by || plan.later.by,
    relevant_themes: plan.relevant_themes || [],
    has_note,
    note_interpreted: Boolean(plan.note_interpreted),
    suggestions: getFallbackSuggestions(mood, plan.relevant_themes || []),
    suggestions_by: 'rules' as const,
  }) as RecommendationResult & Recommendation[];
}

export interface RecommendPhase2Options {
  manualConcerns?: ManualConcernInput[];
  priorityOverrides?: Record<string, PriorityOverrideValue>;
}

/**
 * Main recommendation entry point.
 * Builds constrained now/next pools, optionally invokes Gemini to decide the ordered plan,
 * validates every AI choice and safety rule, and falls back deterministically via buildRulesPlan.
 */
export async function recommend(
  mood: Mood,
  note?: string | null,
  userId: string = 'demo-user',
  constraints?: PoolConstraints,
  diagnosticHook?: (info: string) => void,
  phase2Options?: RecommendPhase2Options
): Promise<RecommendationResult & Recommendation[]> {
  const hasNote = Boolean(
    (note && note.trim().length > 0) ||
      (phase2Options?.manualConcerns && phase2Options.manualConcerns.length > 0)
  );
  const latestFeedback = getLatestFeedbackPerActivity(userId, mood);
  const recentSessions = getRecentSessions(userId, 20);
  const completionCounts = getActivityCompletionCounts(userId);
  const userPreferences = getUserPreferences(userId);
  const feedbackObservations = getFeedbackObservations(userId);
  const detectedThemes = detectThemes(note);

  // Merge user-declared exclusions + discomfort-reported activities BEFORE pool construction & scoring
  const uncomfortableIds = feedbackObservations
    .filter(
      (o) =>
        o.uncomfortable &&
        (!userPreferences.learning_reset_at || o.created_at >= userPreferences.learning_reset_at)
    )
    .map((o) => o.activity_id);

  const effectiveConstraints: PoolConstraints | undefined = (() => {
    const mergedExcludeTypes = Array.from(
      new Set([...(constraints?.excludeTypes || []), ...userPreferences.excluded_types])
    );
    const mergedHardExcludeIds = Array.from(
      new Set([
        ...(constraints?.hardExcludeActivityIds || []),
        ...userPreferences.excluded_activity_ids,
        ...uncomfortableIds,
      ])
    );
    const hasAny =
      Boolean(constraints) ||
      mergedExcludeTypes.length > 0 ||
      mergedHardExcludeIds.length > 0;
    if (!hasAny) return undefined;
    return {
      ...constraints,
      ...(mergedExcludeTypes.length > 0 ? { excludeTypes: mergedExcludeTypes } : {}),
      ...(mergedHardExcludeIds.length > 0
        ? { hardExcludeActivityIds: mergedHardExcludeIds }
        : {}),
    };
  })();

  // Score without themes for unbiased AI pools (buildPools uses mood_fit, quick/relief, feedback & constraints only)
  const scored = scoreCandidates(mood, latestFeedback, recentSessions, {
    detectedThemes: [],
    note: undefined,
  });

  const pools = buildPools(mood, [], scored, latestFeedback, effectiveConstraints);

  const finalizePlan = (rawPlan: WellbeingPlan): RecommendationResult & Recommendation[] => {
    const enrichedPlan = applyMultiScenarioLayer({
      plan: rawPlan,
      mood,
      note,
      manualConcerns: phase2Options?.manualConcerns,
      priorityOverrides: phase2Options?.priorityOverrides,
      constraints: effectiveConstraints,
      recentFeedback: latestFeedback,
      recentSessions,
      feedbackObservations,
      userPreferences,
    });
    return createPlanRecommendationResult(mood, enrichedPlan, pools.constraints_relaxed, hasNote);
  };

  // 1. Safety check guard: NEVER call Gemini if safety trigger is present
  if (note && checkSafety(note).triggered) {
    const rulesPlan = buildRulesPlan(mood, detectedThemes, note, pools, {
      constraints: effectiveConstraints,
    });
    return finalizePlan(rulesPlan);
  }

  // 2. Rules-only conditions: DEMO_MODE or missing API key
  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;
  if (isDemoMode || !apiKey || apiKey.trim() === '') {
    const rulesPlan = buildRulesPlan(mood, detectedThemes, note, pools, {
      constraints: effectiveConstraints,
    });
    return finalizePlan(rulesPlan);
  }

  // 3. Build anonymised feedback summary (rating under this mood + completion count, never user_id)
  const feedbackSummary: Record<string, FeedbackSummaryItem> = {};
  const feedbackMap = new Map(latestFeedback.map((f) => [f.activity_id, f]));
  const allPoolIds = new Set([
    ...pools.now_pool.map((a) => a.id),
    ...pools.next_pool.map((a) => a.id),
  ]);
  for (const id of allPoolIds) {
    const fb = feedbackMap.get(id);
    const timesDone = completionCounts[id] || 0;
    if (fb || timesDone > 0) {
      feedbackSummary[id] = {
        rating:
          fb?.rating === 'yes'
            ? 'liked'
            : fb?.rating === 'a_little'
            ? 'neutral'
            : fb?.rating === 'no'
            ? 'disliked'
            : 'neutral',
        times_done: timesDone,
      };
    }
  }

  // 4. Call Gemini once to decide the ordered plan, then validate with validatePlan
  const aiOutcome = await getAiPlan({
    mood,
    note,
    detectedThemes,
    pools,
    feedbackSummary,
    timeoutMs: 8000,
    diagnosticHook,
  });

  if (aiOutcome) {
    return finalizePlan(aiOutcome.plan);
  }

  // 5. Complete fallback to deterministic rules plan
  const fallbackPlan = buildRulesPlan(mood, detectedThemes, note, pools, {
    constraints: effectiveConstraints,
  });
  return finalizePlan(fallbackPlan);
}
