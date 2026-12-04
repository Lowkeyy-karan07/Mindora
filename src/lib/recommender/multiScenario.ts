import {
  Activity,
  ActivityEnvironment,
  CheckinConstraintsInput,
  DeferredConcernItem,
  ExerciseCustomization,
  FeedbackObservation,
  LatestActivityFeedback,
  ManualConcernInput,
  Mood,
  Need,
  PlanNextItem,
  PlanNowItem,
  PriorityOverrideValue,
  ScenarioConcern,
  Session,
  SituationActionStep,
  Theme,
  UserPlaybookPreferences,
  WellbeingPlan,
} from '@/types';
import { getAllActivities } from '../catalog';
import { checkSafety } from '../safety';
import {
  deriveTimeOfDayContext,
  resolveContextualEffectiveness,
} from '../playbook/learning';
import { scoreAndRankConcerns } from './priority';
import { mergeAndDeduplicateConcerns, normalizeManualConcerns } from './schema';
import { detectThemes } from './themes';
import { matchHighConfidenceSituation } from './fallbackTemplates';

const PRACTICAL_UNSAFE_TERMS =
  /\b(lawyer|attorney|lawsuit|legal\s+(?:advice|action|counsel)|sue|court|litigat(?:e|ion)|breach\s+of\s+contract|medication|medicine|prescribe|prescription|pills|supplements?|diet|diets|diagnos(?:e|is|ed)|medical\s+(?:advice|treatment|diagnosis)|clinical|psychiatric|therapist|psychiatrist|therapy|retaliat(?:e|ion)|revenge|financial\s+(?:advice|advisor)|guaranteed\s+cure)\b/i;

function isTextSafeForPlan(text: string): boolean {
  if (!text || typeof text !== 'string') return false;
  if (checkSafety(text).triggered) return false;
  if (PRACTICAL_UNSAFE_TERMS.test(text)) return false;
  return true;
}

export const MULTI_OBJECTIVE_WEIGHTS = {
  concernPriorityRelevance: 0.30,
  moodAndNeedMatch: 0.25,
  userPreferenceAndHistory: 0.15,
  recentHelpfulness: 0.15,
  availableTimeFit: 0.05,
  environmentFit: 0.05,
  repetitionPenalty: 0.05,
} as const;

export interface ExtendedConstraints extends Omit<CheckinConstraintsInput, 'maxMinutes'> {
  maxMinutes?: number | null;
  excludeActivityIds?: string[];
  hardExcludeActivityIds?: string[];
  preferQuick?: boolean;
  whatNotToSuggest?: string[];
}

export interface ScoredCandidateDetail {
  activity: Activity;
  totalScore: number;
  matchedConcernIds: string[];
  matchedConcernTitles: string[];
  contextualExplanation?: string;
  breakdown: {
    concernPriorityRelevance: number;
    moodAndNeedMatch: number;
    userPreferenceAndHistory: number;
    recentHelpfulness: number;
    availableTimeFit: number;
    environmentFit: number;
    repetitionPenalty: number;
  };
}

export interface EligibilityFilterResult {
  eligible: Activity[];
  excludedCount: number;
  appliedRules: string[];
}

const NIGHTTIME_PATTERN =
  /\b(3\s*am|2\s*am|1\s*am|4\s*am|late night|midnight|can't sleep|cannot sleep|cant sleep|haven't slept|havent slept|no sleep|insomnia|wide awake|tonight in bed|middle of the night)\b/i;

const DISCREET_PATTERN =
  /\b(at work|in office|in class|classroom|library|public|quietly|discreet|around people|crowded|desk|lecture hall|commute|train|bus)\b/i;

const RESOLVED_PREFIX_PATTERN =
  /\b(used to|already resolved|sorted out|over now|finished|moved past|no longer|in the past|last month|last year|previously)\b/i;

const CONCERN_TITLE_BY_THEME: Record<Theme, string> = {
  academics: 'Academic stress',
  sleep: 'Sleep difficulties',
  conflict: 'Interpersonal conflict',
  loneliness: 'Loneliness and disconnection',
  work: 'Work pressure and tasks',
  relationships: 'Relationship strain',
  health_worry: 'Health worry',
  money: 'Financial stress',
  teamwork: 'Teamwork friction',
  general: 'General emotional strain',
};

const CONCERN_NEEDS_BY_THEME: Record<Theme, Need[]> = {
  academics: ['focus', 'calm', 'clarity'],
  sleep: ['rest', 'calm'],
  conflict: ['calm', 'clarity', 'reflect'],
  loneliness: ['connection', 'comfort'],
  work: ['focus', 'clarity', 'calm'],
  relationships: ['calm', 'comfort', 'reflect'],
  health_worry: ['calm', 'comfort'],
  money: ['clarity', 'calm'],
  teamwork: ['clarity', 'focus', 'calm'],
  general: ['calm'],
};

function splitIntoClauses(note: string): string[] {
  return note
    .split(/(?:[.!?;]+|,\s*(?:and|but)?\s*|\band\b|\bbut\b)/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

function inferFactorFromText(clause: string): {
  intensity: number | null;
  urgency: number | null;
  functional_impact: number | null;
  persistence: number | null;
  uncertainty: string | null;
} {
  const lower = clause.toLowerCase();

  let urgency: number | null = null;
  if (/\b(tomorrow|tonight|right now|urgent|today|in an hour|this morning|deadline|3\s*am|2\s*am|1\s*am)\b/.test(lower)) {
    urgency = 8.5;
  } else if (/\b(this week|next few days|soon|upcoming|next week)\b/.test(lower)) {
    urgency = 6.0;
  }

  let intensity: number | null = null;
  if (/\b(panick|can't breathe|cant breathe|falling apart|breaking down|devastat|terrified|unbearable|exhausted|sobbing|furious)\b/.test(lower)) {
    intensity = 8.5;
  } else if (/\b(haven't slept|havent slept|cannot sleep|can't sleep|argued|fight|overwhelmed|stressed|anxious|worried|lonely|isolated|upset|drained)\b/.test(lower)) {
    intensity = 6.5;
  }

  let functional_impact: number | null = null;
  if (/\b(haven't slept|havent slept|cannot sleep|can't sleep|can't focus|cant focus|can't think|missing|falling behind|failing|stopped)\b/.test(lower)) {
    functional_impact = 8.0;
  } else if (/\b(distracted|tired|exhausted|hard to focus|unproductive|struggling)\b/.test(lower)) {
    functional_impact = 6.0;
  }

  let persistence: number | null = null;
  if (/\b(every night|every day|all week|for weeks|for months|constantly|always|nonstop|days in a row)\b/.test(lower)) {
    persistence = 8.0;
  } else if (/\b(again|lately|recently|still|for days)\b/.test(lower)) {
    persistence = 6.0;
  }

  const missing: string[] = [];
  if (intensity === null) missing.push('intensity');
  if (urgency === null) missing.push('urgency');
  if (functional_impact === null) missing.push('functional_impact');
  if (persistence === null) missing.push('persistence');

  return {
    intensity,
    urgency,
    functional_impact,
    persistence,
    uncertainty:
      missing.length > 0
        ? `Estimated without inventing missing details (${missing.join(', ')} not stated).`
        : null,
  };
}

export function detectEnvironmentAndNighttime(
  note?: string | null,
  constraints?: ExtendedConstraints
): { isNighttime: boolean; discreetOnly: boolean; environmentHint: ActivityEnvironment } {
  const text = note || '';
  const isNighttime = Boolean(constraints?.isNighttime || NIGHTTIME_PATTERN.test(text));
  const discreetOnly = Boolean(
    constraints?.discreetOnly ||
      constraints?.environment === 'quiet_discreet' ||
      DISCREET_PATTERN.test(text)
  );
  const environmentHint: ActivityEnvironment =
    constraints?.environment ??
    (discreetOnly ? 'quiet_discreet' : isNighttime ? 'home_private' : 'any');
  return { isNighttime, discreetOnly, environmentHint };
}

/**
 * Deterministic multi-concern extraction for rules mode & manual input merging.
 * Supports multiple simultaneous concerns, resolved/historical phrasing, and unknown scenarios.
 */
export function inferRulesConcerns(
  mood: Mood,
  note?: string | null,
  manualConcerns: ManualConcernInput[] = [],
  priorityOverrides: Record<string, PriorityOverrideValue> = {},
  constraints?: ExtendedConstraints
): {
  concerns: ScenarioConcern[];
  isNighttime: boolean;
  discreetOnly: boolean;
  environmentHint: ActivityEnvironment;
  noteHasExplicitThemes: boolean;
} {
  const rawNote = typeof note === 'string' ? note.trim() : '';
  const { isNighttime, discreetOnly, environmentHint } = detectEnvironmentAndNighttime(
    rawNote,
    constraints
  );

  const extracted: ScenarioConcern[] = [];
  const clauses = rawNote ? splitIntoClauses(rawNote) : [];
  const seenThemes = new Set<Theme>();

  for (const clause of clauses) {
    const clauseThemes = detectThemes(clause).filter((t) => t !== 'general');
    const isResolved = RESOLVED_PREFIX_PATTERN.test(clause);
    const factors = inferFactorFromText(clause);
    const clauseConstraints: string[] = [];
    if (isNighttime) clauseConstraints.push('nighttime_rest_first');
    if (discreetOnly) clauseConstraints.push('quiet_discreet');

    if (clauseThemes.length > 0) {
      // Suppress overlapping redundant pairs within one clause while keeping genuinely distinct domains
      // (e.g. "3am can't sleep before exam tomorrow" keeps BOTH sleep + academics).
      const dedupedClauseThemes = clauseThemes.filter((t) => {
        if (t === 'relationships' && clauseThemes.includes('conflict')) return false;
        if (t === 'work' && clauseThemes.includes('teamwork')) return false;
        return true;
      });
      for (const theme of dedupedClauseThemes) {
        if (seenThemes.has(theme)) continue;
        seenThemes.add(theme);
        extracted.push({
          id: `rules-${theme}-${extracted.length + 1}`,
          title: CONCERN_TITLE_BY_THEME[theme],
          theme,
          description: clause,
          status: isResolved ? 'resolved' : 'active',
          intensity: factors.intensity,
          urgency: factors.urgency,
          functional_impact: factors.functional_impact,
          persistence: factors.persistence,
          needs: CONCERN_NEEDS_BY_THEME[theme] || ['calm'],
          constraints: clauseConstraints,
          supporting_text: clause,
          uncertainty: factors.uncertainty,
          source: 'rules',
        });
      }
    } else if (matchHighConfidenceSituation(clause)) {
      const matched = matchHighConfidenceSituation(clause)!;
      const mappedTheme: Theme =
        matched === 'exam'
          ? 'academics'
          : matched === 'romance'
          ? 'relationships'
          : matched;
      if (!seenThemes.has(mappedTheme)) {
        seenThemes.add(mappedTheme);
        extracted.push({
          id: `rules-${mappedTheme}-${extracted.length + 1}`,
          title:
            matched === 'romance'
              ? 'Romantic / relationship strain'
              : CONCERN_TITLE_BY_THEME[mappedTheme],
          theme: mappedTheme,
          description: clause,
          status: isResolved ? 'resolved' : 'active',
          intensity: factors.intensity,
          urgency: factors.urgency,
          functional_impact: factors.functional_impact,
          persistence: factors.persistence,
          needs: CONCERN_NEEDS_BY_THEME[mappedTheme] || ['calm'],
          constraints: clauseConstraints,
          supporting_text: clause,
          uncertainty: factors.uncertainty,
          source: 'rules',
        });
      }
    }
  }

  // Fallback unknown concern when note has meaningful content with no mapped keyword
  if (rawNote.length > 0 && extracted.length === 0 && manualConcerns.length === 0) {
    const factors = inferFactorFromText(rawNote);
    extracted.push({
      id: 'rules-unknown-1',
      title: 'Unclassified personal concern',
      theme: 'unknown',
      description: rawNote.slice(0, 140),
      status: RESOLVED_PREFIX_PATTERN.test(rawNote) ? 'resolved' : 'active',
      intensity: factors.intensity,
      urgency: factors.urgency,
      functional_impact: factors.functional_impact,
      persistence: factors.persistence,
      needs: mood === 'Sad' ? ['comfort'] : ['calm', 'clarity'],
      constraints: discreetOnly ? ['quiet_discreet'] : [],
      supporting_text: rawNote.slice(0, 140),
      uncertainty:
        'Unmatched free-text scenario in rules mode; partial priority heuristic only.',
      source: 'rules',
    });
  }

  const normalizedManual = normalizeManualConcerns(manualConcerns);
  const merged = mergeAndDeduplicateConcerns(extracted, normalizedManual);
  const ranked = scoreAndRankConcerns(merged, priorityOverrides);

  return {
    concerns: ranked,
    isNighttime,
    discreetOnly,
    environmentHint,
    noteHasExplicitThemes: seenThemes.size > 0,
  };
}

/**
 * Hard eligibility gate applied BEFORE scoring.
 * Never overrides explicit exclusions (`excludeTypes`), duration caps (`maxMinutes`),
 * discreet environment constraints, or late-night stimulation restrictions.
 */
export function filterEligibleActivities(
  activities: Activity[],
  constraints: ExtendedConstraints = {},
  context: {
    isNighttime?: boolean;
    discreetOnly?: boolean;
    whatNotToSuggest?: string[];
  } = {}
): EligibilityFilterResult {
  const appliedRules: string[] = [];
  const excludeTypes = new Set(constraints.excludeTypes || []);
  const excludeIds = new Set([
    ...(constraints.excludeActivityIds || []),
    ...(constraints.hardExcludeActivityIds || []),
  ]);
  const maxMinutes =
    typeof constraints.maxMinutes === 'number' && constraints.maxMinutes > 0
      ? constraints.maxMinutes
      : undefined;
  const env = constraints.environment;
  const discreetOnly = Boolean(constraints.discreetOnly || context.discreetOnly || env === 'quiet_discreet');
  const isNighttime = Boolean(constraints.isNighttime || context.isNighttime);
  const lowEffortOnly = Boolean(constraints.lowEffortOnly);
  const whatNot = (constraints.whatNotToSuggest || context.whatNotToSuggest || []).map((w) =>
    w.toLowerCase().trim()
  );

  if (excludeTypes.size > 0) appliedRules.push(`excludeTypes:${Array.from(excludeTypes).join(',')}`);
  if (maxMinutes !== undefined) appliedRules.push(`maxMinutes:${maxMinutes}`);
  if (discreetOnly) appliedRules.push('discreetOnly');
  if (isNighttime) appliedRules.push('nighttimeNoStimulation');
  if (lowEffortOnly) appliedRules.push('lowEffortOnly');
  if (env && env !== 'any') appliedRules.push(`environment:${env}`);

  const eligible = activities.filter((act) => {
    if (excludeTypes.has(act.type)) return false;
    if (excludeIds.has(act.id)) return false;
    if (maxMinutes !== undefined && act.duration_minutes > maxMinutes) return false;

    if (lowEffortOnly && act.effort_level === 'high') return false;

    if (discreetOnly) {
      const supportsDiscreet =
        act.customization_params?.supports_discreet === true ||
        act.environment?.includes('quiet_discreet');
      if (!supportsDiscreet) return false;
    }

    if (env && env !== 'any' && act.environment && act.environment.length > 0) {
      if (!act.environment.includes(env) && !act.environment.includes('any')) {
        return false;
      }
    }

    if (isNighttime) {
      const tags = act.tags || [];
      if (
        act.id === '25-minute-focus-sprint' ||
        tags.includes('focus_sprint') ||
        (act.effort_level === 'high' && act.type === 'break')
      ) {
        return false;
      }
    }

    if (whatNot.length > 0) {
      const haystack = `${act.id} ${act.title} ${act.type} ${act.description} ${(act.tags || []).join(' ')}`.toLowerCase();
      for (const forbidden of whatNot) {
        if (!forbidden) continue;
        if (forbidden.includes('breathing') && act.type === 'breathing') return false;
        if (forbidden.includes('journaling') && act.type === 'journaling') return false;
        if (forbidden.includes('grounding') && act.type === 'grounding') return false;
        if (forbidden.includes('break') && act.type === 'break') return false;
        if (
          (forbidden.includes('study') || forbidden.includes('work') || forbidden.includes('focus sprint')) &&
          (act.id === '25-minute-focus-sprint' || (act.tags || []).includes('focus_sprint') || (act.tags || []).includes('study'))
        ) {
          return false;
        }
        if (forbidden.length >= 4 && haystack.includes(forbidden)) return false;
      }
    }

    return true;
  });

  return {
    eligible,
    excludedCount: activities.length - eligible.length,
    appliedRules,
  };
}

/**
 * Multi-objective weighted activity scoring for multi-scenario plans.
 */
export function scoreActivitiesForConcerns(
  eligibleActivities: Activity[],
  params: {
    mood: Mood;
    activeConcerns: ScenarioConcern[];
    recentFeedback?: LatestActivityFeedback[];
    recentSessions?: Session[];
    constraints?: ExtendedConstraints;
    environmentHint?: ActivityEnvironment;
    feedbackObservations?: FeedbackObservation[];
    userPreferences?: UserPlaybookPreferences | null;
  }
): ScoredCandidateDetail[] {
  const {
    mood,
    activeConcerns,
    recentFeedback = [],
    recentSessions = [],
    constraints = {},
    environmentHint = 'any',
    feedbackObservations = [],
    userPreferences = null,
  } = params;

  const feedbackMap = new Map(recentFeedback.map((f) => [f.activity_id, f]));
  const recentIds = new Set(recentSessions.slice(0, 5).map((s) => s.activity_id));
  const primaryTheme = activeConcerns.find((c) => c.theme !== 'unknown')?.theme ?? null;
  const timeContext = deriveTimeOfDayContext();
  const totalPrioritySum = activeConcerns.reduce(
    (sum, c) => sum + Math.max(10, c.priority?.effective_score ?? 45),
    0
  );

  const scored = eligibleActivities.map((act) => {
    // 1. Concern priority relevance
    const matchedConcernIds: string[] = [];
    const matchedConcernTitles: string[] = [];
    let concernRelevance = 0;

    if (activeConcerns.length === 0) {
      concernRelevance = (act.mood_fit?.[mood] ?? 0) >= 2 ? 0.65 : 0.4;
    } else {
      let weightedMatch = 0;
      for (const concern of activeConcerns) {
        const weight = Math.max(10, concern.priority?.effective_score ?? 45) / Math.max(1, totalPrioritySum);
        const themeMatch =
          concern.theme !== 'unknown' && (act.target_themes || []).includes(concern.theme);
        const needOverlap = concern.needs.some(
          (n) => (act.emotional_needs || []).includes(n) || act.relief === (n === 'calm' || n === 'rest' ? 'calm' : n === 'comfort' ? 'lift' : 'both')
        );

        let scoreForConcern = 0;
        if (themeMatch && needOverlap) scoreForConcern = 1.0;
        else if (themeMatch) scoreForConcern = 0.85;
        else if (needOverlap) scoreForConcern = 0.55;
        else if (concern.theme === 'unknown' && (act.target_themes || []).includes('general')) {
          scoreForConcern = 0.6;
        }

        if (scoreForConcern >= 0.55) {
          matchedConcernIds.push(concern.id);
          matchedConcernTitles.push(concern.title);
        }
        weightedMatch += weight * scoreForConcern;
      }
      concernRelevance = Math.min(1, weightedMatch * 1.15);
    }

    // 2. Mood & emotional need match
    const moodFitRaw = act.mood_fit?.[mood] ?? 0;
    const moodNorm = moodFitRaw / 3;
    const allNeeds = new Set(activeConcerns.flatMap((c) => c.needs));
    const actNeeds = act.emotional_needs || [];
    const needMatches = actNeeds.filter((n) => allNeeds.has(n)).length;
    const needNorm = allNeeds.size > 0 ? Math.min(1, needMatches / Math.min(2, allNeeds.size)) : moodNorm;
    const moodAndNeedMatch = Math.min(1, 0.7 * moodNorm + 0.3 * needNorm);

    // 3 & 4. User preference, saved favorites, discomfort & Bayesian contextual helpfulness
    const contextual = resolveContextualEffectiveness({
      activity: act,
      observations: feedbackObservations,
      preferences: userPreferences,
      mood,
      theme: primaryTheme,
      timeContext,
    });

    const fb = feedbackMap.get(act.id);
    const isSavedFavorite = userPreferences?.saved_activity_ids.includes(act.id) ?? false;
    let userPreferenceAndHistory = 0.5;
    if (contextual.explicitlyExcluded || contextual.discomfortCount > 0) {
      userPreferenceAndHistory = 0.0;
    } else if (isSavedFavorite) {
      userPreferenceAndHistory = 0.95;
    } else if (fb?.effectivePreference !== undefined) {
      userPreferenceAndHistory = Math.max(0, Math.min(1, 0.5 + fb.effectivePreference / 10));
    } else if (fb?.rating === 'yes') {
      userPreferenceAndHistory = 0.9;
    } else if (fb?.rating === 'a_little') {
      userPreferenceAndHistory = 0.65;
    } else if (fb?.rating === 'no' || contextual.dislikedByUser) {
      userPreferenceAndHistory = 0.1;
    }

    // Use Bayesian contextual effectiveness when observations exist, else fallback to latest fb or 0.50 neutral prior
    const recentHelpfulness =
      contextual.observationCount > 0
        ? contextual.effectiveness
        : fb?.rating === 'yes'
        ? 1.0
        : fb?.rating === 'a_little'
        ? 0.6
        : fb?.rating === 'no'
        ? 0.0
        : 0.5;

    // 5. Available time fit (honoring preferred_duration when no explicit maxMinutes is set)
    let availableTimeFit = 0.7;
    if (constraints.maxMinutes && constraints.maxMinutes > 0) {
      const ratio = act.duration_minutes / constraints.maxMinutes;
      availableTimeFit = ratio <= 0.6 ? 1.0 : ratio <= 1.0 ? 0.75 : 0;
    } else if (userPreferences?.preferred_duration) {
      const diff = Math.abs(act.duration_minutes - userPreferences.preferred_duration);
      availableTimeFit = diff === 0 ? 1.0 : diff <= 1 ? 0.85 : 0.45;
    } else if (act.quick || act.duration_minutes <= 3) {
      availableTimeFit = 0.9;
    }

    // 6. Environment fit
    const targetEnv = constraints.environment || environmentHint || 'any';
    const actEnvs = act.environment || ['any'];
    const environmentFit =
      targetEnv === 'any'
        ? 0.75
        : actEnvs.includes(targetEnv)
        ? 1.0
        : actEnvs.includes('any')
        ? 0.65
        : 0.25;

    // 7. Repetition penalty (1 = fresh, 0 = repeated recently)
    const repetitionScore = recentIds.has(act.id) ? 0.0 : 1.0;

    const w = MULTI_OBJECTIVE_WEIGHTS;
    const discomfortPenalty =
      contextual.discomfortCount > 0 ? 0.45 : contextual.dislikedByUser ? 0.2 : 0;
    const contextualBoost =
      !contextual.dislikedByUser &&
      contextual.discomfortCount === 0 &&
      (contextual.source === 'theme_exact' || contextual.source === 'mood_exact') &&
      contextual.effectiveness >= 0.6
        ? Math.min(0.22, (contextual.effectiveness - 0.5) * 0.8)
        : 0;
    const totalScore = Math.max(
      0,
      w.concernPriorityRelevance * concernRelevance +
        w.moodAndNeedMatch * moodAndNeedMatch +
        w.userPreferenceAndHistory * userPreferenceAndHistory +
        w.recentHelpfulness * recentHelpfulness +
        w.availableTimeFit * availableTimeFit +
        w.environmentFit * environmentFit +
        w.repetitionPenalty * repetitionScore +
        contextualBoost -
        discomfortPenalty
    );

    return {
      activity: act,
      totalScore: Math.round(totalScore * 1000) / 1000,
      matchedConcernIds,
      matchedConcernTitles,
      ...(contextual.explanation ? { contextualExplanation: contextual.explanation } : {}),
      breakdown: {
        concernPriorityRelevance: Math.round(concernRelevance * 100) / 100,
        moodAndNeedMatch: Math.round(moodAndNeedMatch * 100) / 100,
        userPreferenceAndHistory: Math.round(userPreferenceAndHistory * 100) / 100,
        recentHelpfulness: Math.round(recentHelpfulness * 100) / 100,
        availableTimeFit: Math.round(availableTimeFit * 100) / 100,
        environmentFit: Math.round(environmentFit * 100) / 100,
        repetitionPenalty: recentIds.has(act.id) ? -1 : 0,
      },
    };
  });

  return scored.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    const fitDiff = (b.activity.mood_fit?.[mood] ?? 0) - (a.activity.mood_fit?.[mood] ?? 0);
    if (fitDiff !== 0) return fitDiff;
    return a.activity.duration_minutes - b.activity.duration_minutes;
  });
}

/**
 * Derives safe runtime exercise customization parameters within catalog bounds (Phase 2E).
 */
export function buildExerciseCustomization(
  activity: Activity,
  params: {
    mood: Mood;
    topConcern?: ScenarioConcern;
    constraints?: ExtendedConstraints;
    isNighttime?: boolean;
    discreetOnly?: boolean;
    userPreferences?: UserPlaybookPreferences | null;
  }
): ExerciseCustomization {
  const {
    mood,
    topConcern,
    constraints = {},
    isNighttime = false,
    discreetOnly = false,
    userPreferences = null,
  } = params;
  const bounds = activity.customization_params || {};
  const [minDur, maxDur] = bounds.duration_range || [1, Math.max(2, activity.duration_minutes)];

  let durationMinutes = activity.duration_minutes;
  if (typeof constraints.maxMinutes === 'number' && constraints.maxMinutes > 0) {
    durationMinutes = Math.max(minDur, Math.min(durationMinutes, constraints.maxMinutes, maxDur));
  } else if (userPreferences?.preferred_duration) {
    durationMinutes = Math.max(
      minDur,
      Math.min(userPreferences.preferred_duration, maxDur)
    );
  } else if (mood === 'Overwhelmed' || (topConcern?.priority?.effective_score ?? 0) >= 75) {
    durationMinutes = Math.max(minDur, Math.min(durationMinutes, Math.max(minDur, activity.duration_minutes - 1)));
  }

  const isUrgent =
    (typeof constraints.maxMinutes === 'number' && constraints.maxMinutes <= 2) ||
    (topConcern?.urgency ?? 0) >= 8;

  const guidance_length: ExerciseCustomization['guidance_length'] =
    userPreferences?.preferred_guidance_length ??
    (isUrgent
      ? 'short'
      : topConcern?.theme === 'unknown' || activity.type === 'journaling'
      ? 'detailed'
      : 'standard');

  const pacing: ExerciseCustomization['pacing'] =
    isNighttime || mood === 'Anxious' || mood === 'Overwhelmed' ? 'gentle' : 'steady';

  const discreet_mode = Boolean(
    (discreetOnly || constraints.discreetOnly) && (bounds.supports_discreet ?? true)
  );

  let reflection_prompt: string | undefined;
  let contextual_example: string | undefined;
  if (activity.type === 'journaling' && topConcern) {
    if (topConcern.theme === 'academics') {
      reflection_prompt = `Name the single most manageable exam or study topic in "${topConcern.title}", then write down what can wait until later.`;
      contextual_example = 'Example: "Ch. 3 summary sheet for 15 minutes; leave Ch. 7 till tomorrow."';
    } else if (topConcern.theme === 'conflict' || topConcern.theme === 'relationships') {
      reflection_prompt = `Without judging yourself or the other person, note the key boundary or feeling underneath "${topConcern.title}".`;
      contextual_example = 'Example: "I felt overwhelmed during our talk and want a calmer time to finish discussing it."';
    } else if (topConcern.theme === 'sleep') {
      reflection_prompt = 'Write down any looping nighttime worry so your mind knows it is safely parked until morning.';
      contextual_example = 'Example: "Review tomorrow\'s morning schedule at 8:30am — not tonight."';
    } else {
      reflection_prompt = `Notice what feels heaviest about "${topConcern.title}", and write one gentle, realistic boundary for today.`;
    }
  }

  const optional_steps: string[] = [];
  if (discreet_mode && activity.type === 'breathing') {
    optional_steps.push('Silent discreet tip: breathe quietly through your nose with eyes open.');
  } else if (isNighttime && activity.type === 'grounding') {
    optional_steps.push('Optional rest tip: keep lighting dim and let posture stay soft.');
  }

  return {
    duration_minutes: durationMinutes,
    guidance_length,
    ...(reflection_prompt ? { reflection_prompt } : {}),
    ...(contextual_example ? { contextual_example } : {}),
    discreet_mode,
    pacing,
    ...(optional_steps.length > 0 ? { optional_steps } : {}),
  };
}

/**
 * Generates context-specific practical advice steps and nighttime deferrals (Phase 2F).
 * Strictly non-clinical; excludes medical, legal, and financial advice.
 */
export function buildMultiConcernPracticalSteps(
  activeConcerns: ScenarioConcern[],
  isNighttime: boolean
): {
  action_steps: SituationActionStep[];
  next_step: string;
  deferred_concerns: DeferredConcernItem[];
} {
  const steps: SituationActionStep[] = [];
  const deferred_concerns: DeferredConcernItem[] = [];

  for (const concern of activeConcerns) {
    if (
      isNighttime &&
      concern.theme !== 'sleep' &&
      (concern.theme === 'academics' ||
        concern.theme === 'work' ||
        concern.theme === 'conflict' ||
        concern.theme === 'money' ||
        concern.theme === 'teamwork')
    ) {
      deferred_concerns.push({
        concern_id: concern.id,
        title: concern.title,
        reason:
          'Late-night hours: prioritizing rest first helps steady energy before tackling daytime stressors.',
        suggested_when: 'morning',
        requires_consent: true,
      });
    }
  }

  const pushUniqueStep = (candidate: SituationActionStep) => {
    if (
      steps.length < 3 &&
      !steps.some((s) => s.step.toLowerCase() === candidate.step.toLowerCase()) &&
      isTextSafeForPlan(`${candidate.step} ${candidate.detail}`)
    ) {
      steps.push(candidate);
    }
  };

  for (const concern of activeConcerns) {
    if (steps.length >= 3) break;
    switch (concern.theme) {
      case 'sleep':
        pushUniqueStep({
          step: 'Protect calm rest tonight',
          detail: 'Dim bright screens and park tomorrow\'s worries on paper before trying to sleep.',
          time: 'now',
        });
        break;
      case 'academics':
        pushUniqueStep(
          isNighttime
            ? {
                step: 'Park exam plan for morning',
                detail: 'Write down your first morning study topic on a sticky note and resume after rest.',
                time: 'today',
              }
            : {
                step: 'Outline top 2 exam topics',
                detail: 'List the two highest-priority sections first rather than trying to cover everything at once.',
                time: 'now',
              }
        );
        break;
      case 'conflict':
      case 'relationships':
        pushUniqueStep({
          step: 'Pause before tense replies',
          detail: 'Give yourself a calm window before responding, and note two neutral "I feel" points first.',
          time: isNighttime ? 'today' : 'now',
        });
        break;
      case 'loneliness':
        pushUniqueStep({
          step: 'Send one low-pressure hello',
          detail: 'Share a brief friendly text or spend 15 minutes around gentle background company tomorrow.',
          time: isNighttime ? 'today' : 'this_week',
        });
        break;
      case 'work':
      case 'teamwork':
        pushUniqueStep({
          step: 'Pick one tiny visible step',
          detail: 'Isolate one concrete 10-minute subtask and put remaining items out of sight.',
          time: isNighttime ? 'today' : 'now',
        });
        break;
      case 'money':
        pushUniqueStep({
          step: 'List essential upcoming expenses',
          detail: 'Jot down only this week\'s fixed priorities on paper so numbers stop spinning in your head.',
          time: 'today',
        });
        break;
      default:
        pushUniqueStep({
          step: 'Focus on one small steady step',
          detail: `Keep "${concern.title.slice(0, 40)}" gentle today: pick a tiny manageable step rather than fixing everything at once.`,
          time: 'now',
        });
        break;
    }
  }

  // Pad to 3 safe everyday steps ensuring at least one 'now'
  const fillers: SituationActionStep[] = [
    {
      step: 'Take one quiet grounding minute',
      detail: 'Let your shoulders soften and release tension before choosing your next action.',
      time: 'now',
    },
    {
      step: 'Protect one restful break',
      detail: 'Step away briefly from notifications and screens for five calm minutes today.',
      time: 'today',
    },
    {
      step: 'Revisit top priority lightly',
      detail: 'Check back in once your energy feels steadier to adjust your plan if needed.',
      time: 'this_week',
    },
  ];
  for (const f of fillers) {
    if (steps.length < 3) pushUniqueStep(f);
  }
  if (!steps.some((s) => s.time === 'now') && steps.length > 0) {
    steps[0] = { ...steps[0], time: 'now' };
  }

  const next_step =
    deferred_concerns.length > 0 && isNighttime
      ? `Park "${deferred_concerns[0].title}" on paper for tomorrow morning if you choose to prioritize rest tonight.`
      : steps[0]?.detail || 'Take one small, steady step right now.';

  return { action_steps: steps, next_step, deferred_concerns };
}

/**
 * Runs deterministic greedy multi-concern activity selection and builds customization + concern attribution.
 */
export function selectMultiScenarioPlanItems(params: {
  mood: Mood;
  activeConcerns: ScenarioConcern[];
  recentFeedback?: LatestActivityFeedback[];
  recentSessions?: Session[];
  constraints?: ExtendedConstraints;
  isNighttime?: boolean;
  discreetOnly?: boolean;
  environmentHint?: ActivityEnvironment;
  whatNotToSuggest?: string[];
  allowEmptyNowWhenStrict?: boolean;
  feedbackObservations?: FeedbackObservation[];
  userPreferences?: UserPlaybookPreferences | null;
}): {
  nowItem: PlanNowItem | null;
  nextItems: PlanNextItem[];
  eligibleCount: number;
  constraintsRelaxed: boolean;
  appliedRules: string[];
} {
  const {
    mood,
    activeConcerns,
    recentFeedback = [],
    recentSessions = [],
    constraints = {},
    isNighttime = false,
    discreetOnly = false,
    environmentHint = 'any',
    whatNotToSuggest = [],
    feedbackObservations = [],
    userPreferences = null,
  } = params;

  const filterResult = filterEligibleActivities(getAllActivities(), constraints, {
    isNighttime,
    discreetOnly,
    whatNotToSuggest,
  });

  if (filterResult.eligible.length === 0) {
    return {
      nowItem: null,
      nextItems: [],
      eligibleCount: 0,
      constraintsRelaxed: false,
      appliedRules: filterResult.appliedRules,
    };
  }

  const scored = scoreActivitiesForConcerns(filterResult.eligible, {
    mood,
    activeConcerns,
    recentFeedback,
    recentSessions,
    constraints,
    environmentHint,
    feedbackObservations,
    userPreferences,
  });

  const quickCandidates = scored.filter(
    (s) => (s.activity.quick === true || s.activity.duration_minutes <= 2) && (s.activity.mood_fit?.[mood] ?? 0) >= 1
  );
  const topNow = quickCandidates[0] || scored.find((s) => s.activity.quick || s.activity.duration_minutes <= 2) || scored[0];

  const coveredConcernIds = new Set<string>(topNow.matchedConcernIds);
  const nowItem: PlanNowItem = {
    activity: topNow.activity,
    reason: topNow.contextualExplanation
      ? `${topNow.contextualExplanation} Suited to quick relief right now.`
      : topNow.matchedConcernTitles.length > 0
      ? `Immediate relief suited to your ${mood.toLowerCase()} state and ${topNow.matchedConcernTitles[0].toLowerCase()}.`
      : `Quick ${topNow.activity.duration_minutes}-minute reset tailored to feeling ${mood.toLowerCase()}.`,
    instruction: `Take ${topNow.activity.duration_minutes} gentle minute(s) for ${topNow.activity.title}.`,
    by: 'rules',
    personalised_by: 'rules',
    customization: buildExerciseCustomization(topNow.activity, {
      mood,
      topConcern: activeConcerns.find((c) => topNow.matchedConcernIds.includes(c.id)) || activeConcerns[0],
      constraints,
      isNighttime,
      discreetOnly,
      userPreferences,
    }),
    target_concern_ids: topNow.matchedConcernIds,
    target_concern_titles: topNow.matchedConcernTitles,
  };

  const nextItems: PlanNextItem[] = [];
  const chosenTypes: Record<string, number> = { [topNow.activity.type]: 1 };
  const remaining = scored.filter((s) => s.activity.id !== topNow.activity.id);

  for (let slot = 0; slot < 2; slot++) {
    let bestCandidate: ScoredCandidateDetail | null = null;
    let bestAdjustedScore = -Infinity;

    for (const candidate of remaining) {
      if (nextItems.some((n) => n.activity.id === candidate.activity.id)) continue;
      if ((chosenTypes[candidate.activity.type] || 0) >= 2) continue;

      const uncoversNewConcern = candidate.matchedConcernIds.some((id) => !coveredConcernIds.has(id));
      const diversityBonus = candidate.activity.type !== topNow.activity.type ? 0.08 : 0;
      const coverageBonus = uncoversNewConcern ? 0.28 : 0;
      const adjScore = candidate.totalScore + diversityBonus + coverageBonus;

      if (adjScore > bestAdjustedScore) {
        bestAdjustedScore = adjScore;
        bestCandidate = candidate;
      }
    }

    if (!bestCandidate) break;

    for (const id of bestCandidate.matchedConcernIds) {
      coveredConcernIds.add(id);
    }
    chosenTypes[bestCandidate.activity.type] = (chosenTypes[bestCandidate.activity.type] || 0) + 1;

    const targetConcern =
      activeConcerns.find((c) => bestCandidate!.matchedConcernIds.includes(c.id)) ||
      activeConcerns[0];

    nextItems.push({
      activity: bestCandidate.activity,
      reason: bestCandidate.contextualExplanation
        ? `${bestCandidate.contextualExplanation}`
        : bestCandidate.matchedConcernTitles.length > 0
        ? `Supports ${bestCandidate.matchedConcernTitles[0].toLowerCase()} cleanly alongside your current energy.`
        : `Complements your first step with ${bestCandidate.activity.title}.`,
      by: 'rules',
      personalised_by: 'rules',
      customization: buildExerciseCustomization(bestCandidate.activity, {
        mood,
        topConcern: targetConcern,
        constraints,
        isNighttime,
        discreetOnly,
        userPreferences,
      }),
      target_concern_ids: bestCandidate.matchedConcernIds,
      target_concern_titles: bestCandidate.matchedConcernTitles,
    });
  }

  return {
    nowItem,
    nextItems,
    eligibleCount: filterResult.eligible.length,
    constraintsRelaxed: false,
    appliedRules: filterResult.appliedRules,
  };
}

/**
 * Enriches and deterministically reconciles ANY WellbeingPlan (AI or Rules)
 * with multi-scenario priority scoring, strict eligibility enforcement,
 * customization parameters, and deferred nighttime concerns.
 */
export function applyMultiScenarioLayer(params: {
  plan: WellbeingPlan;
  mood: Mood;
  note?: string | null;
  manualConcerns?: ManualConcernInput[];
  priorityOverrides?: Record<string, PriorityOverrideValue>;
  constraints?: ExtendedConstraints;
  recentFeedback?: LatestActivityFeedback[];
  recentSessions?: Session[];
  feedbackObservations?: FeedbackObservation[];
  userPreferences?: UserPlaybookPreferences | null;
}): WellbeingPlan {
  const {
    plan,
    mood,
    note,
    manualConcerns = [],
    priorityOverrides = {},
    constraints = {},
    recentFeedback = [],
    recentSessions = [],
    feedbackObservations = [],
    userPreferences = null,
  } = params;

  const rulesInferred = inferRulesConcerns(
    mood,
    note,
    manualConcerns,
    priorityOverrides,
    constraints
  );

  const aiConcerns = plan.understanding?.concerns || [];
  const mergedConcerns = scoreAndRankConcerns(
    mergeAndDeduplicateConcerns(
      aiConcerns.length > 0 ? aiConcerns : rulesInferred.concerns,
      normalizeManualConcerns(manualConcerns)
    ),
    priorityOverrides
  );

  const activeConcerns = mergedConcerns.filter((c) => c.status === 'active');
  const resolvedConcerns = mergedConcerns.filter((c) => c.status !== 'active');
  const isNighttime = Boolean(
    constraints.isNighttime || plan.understanding?.is_nighttime || rulesInferred.isNighttime
  );
  const discreetOnly = Boolean(
    constraints.discreetOnly || rulesInferred.discreetOnly
  );
  const environmentHint =
    constraints.environment || plan.understanding?.environment_hint || rulesInferred.environmentHint;
  const whatNotToSuggest = [
    ...(plan.understanding?.what_not_to_suggest || []),
    ...(constraints.whatNotToSuggest || []),
  ];

  // Filter current plan items strictly through hard eligibility rules
  const eligibleSet = new Set(
    filterEligibleActivities(getAllActivities(), constraints, {
      isNighttime,
      discreetOnly,
      whatNotToSuggest,
    }).eligible.map((a) => a.id)
  );

  const practical = buildMultiConcernPracticalSteps(activeConcerns, isNighttime);

  // Preserve valid plan picks while attaching customization + concern attribution
  const scoredLookup = new Map(
    scoreActivitiesForConcerns(getAllActivities(), {
      mood,
      activeConcerns,
      recentFeedback,
      recentSessions,
      constraints,
      environmentHint,
      feedbackObservations,
      userPreferences,
    }).map((s) => [s.activity.id, s])
  );

  const primaryTheme = activeConcerns.find((c) => c.theme !== 'unknown')?.theme ?? null;
  const hasThemeFeedbackSignal = Boolean(
    feedbackObservations.some(
      (o) =>
        (!userPreferences?.learning_reset_at || o.created_at >= userPreferences.learning_reset_at) &&
        ((primaryTheme && o.theme === primaryTheme) || (isNighttime && o.time_context === 'night'))
    )
  );
  const hasDiscomfortOrSavedOverride = Boolean(
    userPreferences &&
      (userPreferences.saved_activity_ids.length > 0 ||
        userPreferences.disliked_activity_ids.length > 0 ||
        userPreferences.excluded_activity_ids.length > 0 ||
        userPreferences.excluded_types.length > 0 ||
        userPreferences.preferred_duration !== null)
  );

  const isMultiConcernOrManual =
    activeConcerns.length >= 2 ||
    manualConcerns.length > 0 ||
    Object.keys(priorityOverrides).length > 0 ||
    hasThemeFeedbackSignal ||
    hasDiscomfortOrSavedOverride;

  let finalNow = plan.now;
  let finalNext = plan.next;

  // If priority overrides / multiple distinct concerns / contextual playbook history apply cleanly on rules mode,
  // use multi-concern greedy selection for rules-selected slots
  if (
    isMultiConcernOrManual &&
    plan.now?.by === 'rules' &&
    eligibleSet.size > 0
  ) {
    const multiPick = selectMultiScenarioPlanItems({
      mood,
      activeConcerns,
      recentFeedback,
      recentSessions,
      constraints,
      isNighttime,
      discreetOnly,
      environmentHint,
      whatNotToSuggest,
      feedbackObservations,
      userPreferences,
    });
    if (multiPick.nowItem) {
      finalNow = multiPick.nowItem;
    }
    if (multiPick.nextItems.length > 0 || eligibleSet.size < 3) {
      finalNext = multiPick.nextItems;
    }
  } else {
    // Prune any Next item that fails hard constraints
    finalNext = finalNext.filter((item) => eligibleSet.has(item.activity.id));
  }

  // Attach customization + verified contextual explanation (when supported by actual recorded data)
  if (finalNow && finalNow.activity) {
    const matchInfo = scoredLookup.get(finalNow.activity.id);
    const targetConcern =
      activeConcerns.find((c) => matchInfo?.matchedConcernIds.includes(c.id)) ||
      activeConcerns[0];
    const shouldAppendExplanation =
      matchInfo?.contextualExplanation &&
      !finalNow.reason.includes(matchInfo.contextualExplanation);
    finalNow = {
      ...finalNow,
      reason: shouldAppendExplanation
        ? `${finalNow.reason} (${matchInfo!.contextualExplanation})`
        : finalNow.reason,
      customization:
        finalNow.customization ||
        buildExerciseCustomization(finalNow.activity, {
          mood,
          topConcern: targetConcern,
          constraints,
          isNighttime,
          discreetOnly,
          userPreferences,
        }),
      target_concern_ids:
        finalNow.target_concern_ids || matchInfo?.matchedConcernIds || [],
      target_concern_titles:
        finalNow.target_concern_titles || matchInfo?.matchedConcernTitles || [],
    };
  }

  finalNext = finalNext.map((item) => {
    const matchInfo = scoredLookup.get(item.activity.id);
    const targetConcern =
      activeConcerns.find((c) => matchInfo?.matchedConcernIds.includes(c.id)) ||
      activeConcerns[0];
    const shouldAppendExplanation =
      matchInfo?.contextualExplanation &&
      !item.reason.includes(matchInfo.contextualExplanation);
    return {
      ...item,
      reason: shouldAppendExplanation
        ? `${item.reason} (${matchInfo!.contextualExplanation})`
        : item.reason,
      customization:
        item.customization ||
        buildExerciseCustomization(item.activity, {
          mood,
          topConcern: targetConcern,
          constraints,
          isNighttime,
          discreetOnly,
          userPreferences,
        }),
      target_concern_ids:
        item.target_concern_ids || matchInfo?.matchedConcernIds || [],
      target_concern_titles:
        item.target_concern_titles || matchInfo?.matchedConcernTitles || [],
    };
  });

  // Honest multi-concern rules acknowledgement when >= 2 high-confidence/explicit themes or manual concerns
  let acknowledgement = plan.acknowledgement;
  let situation = plan.situation;
  let later = plan.later;
  let noteInterpreted = plan.note_interpreted;

  const recognizedCount = activeConcerns.filter((c) => c.theme !== 'unknown').length;
  if (
    plan.now?.by === 'rules' &&
    (recognizedCount >= 2 || manualConcerns.length > 0) &&
    isMultiConcernOrManual
  ) {
    const topTitles = activeConcerns.slice(0, 3).map((c) => c.title.toLowerCase());
    acknowledgement =
      topTitles.length >= 2
        ? `Carrying ${topTitles.join(', ')} all at once takes real energy. Mindora prioritized the most pressing concern first while keeping steps small and steady.`
        : `Focused on "${activeConcerns[0]?.title || 'your top concern'}" with steady, non-clinical steps suited to how you feel right now.`;

    situation = {
      summary: isNighttime
        ? 'Focusing on quiet nighttime rest first while daytime obligations are safely parked until morning.'
        : `Balanced across ${activeConcerns.length} active area(s): ${activeConcerns
            .slice(0, 3)
            .map((c) => c.title)
            .join('; ')}.`,
      what_is_in_your_control: isNighttime
        ? 'You can care for your nervous system tonight and defer daytime planning until morning.'
        : 'You can address the top-priority concern with one concrete step while leaving lower-priority tasks parked.',
      action_steps: practical.action_steps,
    };

    later = {
      action_steps: practical.action_steps,
      next_step: practical.next_step,
      by: 'rules',
      personalised_by: 'rules',
    };

    // Honest marker: rules matched multiple explicit keywords or manual concerns cleanly
    if (recognizedCount >= 2 || manualConcerns.length > 0) {
      noteInterpreted = true;
    }
  }

  return {
    ...plan,
    acknowledgement,
    situation,
    later,
    now: finalNow,
    next: finalNext,
    note_interpreted: noteInterpreted,
    deferred_concerns:
      practical.deferred_concerns.length > 0
        ? practical.deferred_concerns
        : plan.deferred_concerns,
    understanding: {
      ...(plan.understanding || {
        main_concern: activeConcerns[0]?.title || `Feeling ${mood.toLowerCase()}`,
        urgency: 'medium',
        time_context: '',
        constraints: [],
        what_not_to_suggest: [],
      }),
      concerns: activeConcerns,
      resolved_concerns: resolvedConcerns,
      is_nighttime: isNighttime,
      environment_hint: environmentHint,
      need: plan.understanding?.need || activeConcerns[0]?.needs[0] || 'calm',
    },
  };
}
