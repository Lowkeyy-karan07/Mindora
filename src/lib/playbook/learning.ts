import {
  Activity,
  BayesianEstimate,
  ContextualBackoffSource,
  ContextualEffectivenessResult,
  FeedbackObservation,
  Mood,
  PlaybookPatternEntry,
  Rating,
  Theme,
  TimeOfDayContext,
  UserPlaybookPreferences,
} from '@/types';
import { getAllActivities } from '../catalog';

export const PRIOR_ALPHA = 2;
export const PRIOR_TOTAL = 4;
export const NEUTRAL_EFFECTIVENESS = PRIOR_ALPHA / PRIOR_TOTAL; // 0.50

export function ratingToReward(rating: Rating): number {
  switch (rating) {
    case 'yes':
      return 1.0;
    case 'a_little':
      return 0.5;
    case 'no':
    default:
      return 0.0;
  }
}

export function deriveTimeOfDayContext(isoTimestamp?: string | null): TimeOfDayContext {
  const d = isoTimestamp ? new Date(isoTimestamp) : new Date();
  const hour = Number.isNaN(d.getTime()) ? new Date().getHours() : d.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

/**
 * Computes Bayesian-smoothed helpfulness:
 * Effectiveness = (2 + SumOfRewards) / (4 + ObservationCount).
 * Deduplicates by session_id so repeated submissions for one session never inflate counts.
 * If both immediate rating and delayed_rating exist on a single observation, averages their rewards once.
 */
export function computeBayesianEstimate(
  observations: FeedbackObservation[]
): BayesianEstimate {
  const dedupedBySession = new Map<string, FeedbackObservation>();
  for (const obs of observations) {
    if (!dedupedBySession.has(obs.session_id)) {
      dedupedBySession.set(obs.session_id, obs);
    }
  }

  let sumRewards = 0;
  let helpfulCount = 0;
  let aLittleCount = 0;
  let noCount = 0;
  let discomfortCount = 0;
  let stoppedEarlyCount = 0;

  for (const obs of dedupedBySession.values()) {
    const immediateReward = ratingToReward(obs.rating);
    const effectiveReward =
      obs.delayed_rating !== undefined && obs.delayed_rating !== null
        ? (immediateReward + ratingToReward(obs.delayed_rating)) / 2
        : immediateReward;

    sumRewards += effectiveReward;

    const effectiveRating = obs.delayed_rating || obs.rating;
    if (effectiveRating === 'yes') helpfulCount++;
    else if (effectiveRating === 'a_little') aLittleCount++;
    else noCount++;

    if (obs.uncomfortable) discomfortCount++;
    if (obs.stopped_early) stoppedEarlyCount++;
  }

  const observationCount = dedupedBySession.size;
  const effectiveness = (PRIOR_ALPHA + sumRewards) / (PRIOR_TOTAL + observationCount);

  return {
    effectiveness: Math.round(effectiveness * 1000) / 1000,
    sumRewards: Math.round(sumRewards * 100) / 100,
    observationCount,
    helpfulCount,
    aLittleCount,
    noCount,
    discomfortCount,
    stoppedEarlyCount,
  };
}

/**
 * Resolves contextual Bayesian effectiveness with deterministic backoff:
 * Theme-specific -> Mood-specific -> Time-context-specific -> General activity history -> Neutral prior (0.50).
 * Explicit exclusions ALWAYS override positive history.
 */
export function resolveContextualEffectiveness(params: {
  activity: Activity;
  observations: FeedbackObservation[];
  preferences?: UserPlaybookPreferences | null;
  mood?: Mood;
  theme?: Theme | 'unknown' | null;
  timeContext?: TimeOfDayContext;
}): ContextualEffectivenessResult {
  const { activity, observations, preferences, mood, theme, timeContext } = params;

  const excludedById = preferences?.excluded_activity_ids.includes(activity.id) ?? false;
  const excludedByType = preferences?.excluded_types.includes(activity.type) ?? false;
  const explicitlyExcluded = excludedById || excludedByType;
  const dislikedByUser = preferences?.disliked_activity_ids.includes(activity.id) ?? false;

  const cutoffMs = preferences?.learning_reset_at
    ? new Date(preferences.learning_reset_at).getTime()
    : 0;

  const activeObs = observations.filter((o) => {
    if (o.activity_id !== activity.id) return false;
    if (cutoffMs > 0) {
      const obsMs = new Date(o.created_at).getTime();
      if (!Number.isNaN(obsMs) && obsMs < cutoffMs) return false;
    }
    return true;
  });

  const generalEst = computeBayesianEstimate(activeObs);

  if (explicitlyExcluded) {
    return {
      activity_id: activity.id,
      effectiveness: 0,
      observationCount: generalEst.observationCount,
      helpfulCount: generalEst.helpfulCount,
      discomfortCount: generalEst.discomfortCount,
      stoppedEarlyCount: generalEst.stoppedEarlyCount,
      source: 'activity_general',
      sparseContext: generalEst.observationCount < 3,
      explicitlyExcluded: true,
      dislikedByUser,
      contextLabel: 'Explicitly excluded',
      explanation: undefined,
    };
  }

  // Filter buckets
  const themeObs =
    theme && theme !== 'unknown'
      ? activeObs.filter((o) => o.theme === theme)
      : [];
  const moodObs = mood ? activeObs.filter((o) => o.mood === mood) : [];
  const timeObs = timeContext
    ? activeObs.filter((o) => o.time_context === timeContext)
    : [];

  let chosenSource: ContextualBackoffSource = 'neutral_prior';
  let chosenEst = generalEst;
  let contextLabel: string | undefined;

  if (themeObs.length >= 2) {
    chosenSource = 'theme_exact';
    chosenEst = computeBayesianEstimate(themeObs);
    contextLabel = `${String(theme).replace('_', ' ')} situations`;
  } else if (mood && moodObs.length >= 2) {
    chosenSource = 'mood_exact';
    chosenEst = computeBayesianEstimate(moodObs);
    contextLabel = `feeling ${mood.toLowerCase()}`;
  } else if (themeObs.length === 1) {
    chosenSource = 'theme_exact';
    chosenEst = computeBayesianEstimate(themeObs);
    contextLabel = `${String(theme).replace('_', ' ')} situations`;
  } else if (mood && moodObs.length === 1) {
    chosenSource = 'mood_exact';
    chosenEst = computeBayesianEstimate(moodObs);
    contextLabel = `feeling ${mood.toLowerCase()}`;
  } else if (timeObs.length >= 2) {
    chosenSource = 'time_exact';
    chosenEst = computeBayesianEstimate(timeObs);
    contextLabel = `${timeContext} check-ins`;
  } else if (generalEst.observationCount >= 1) {
    chosenSource = 'activity_general';
    chosenEst = generalEst;
    contextLabel = 'past sessions';
  }

  let explanation: string | undefined;
  if (chosenEst.observationCount >= 1 && chosenEst.helpfulCount >= 1 && !dislikedByUser && chosenEst.discomfortCount === 0) {
    explanation = `Reported helpful in ${chosenEst.helpfulCount} of ${chosenEst.observationCount} ${contextLabel || 'sessions'}.`;
  }

  return {
    activity_id: activity.id,
    effectiveness: chosenEst.effectiveness,
    observationCount: chosenEst.observationCount,
    helpfulCount: chosenEst.helpfulCount,
    discomfortCount: generalEst.discomfortCount,
    stoppedEarlyCount: generalEst.stoppedEarlyCount,
    source: chosenSource,
    sparseContext: chosenEst.observationCount < 3,
    explicitlyExcluded: false,
    dislikedByUser,
    contextLabel,
    explanation,
  };
}

/**
 * Formats non-overstated, small-sample-honest observed pattern descriptions for the Playbook & Dashboard.
 * Never prints percentages on small samples; reports exact counts ("Helpful in X of Y sessions").
 */
export function buildObservedPatterns(
  observations: FeedbackObservation[],
  preferences?: UserPlaybookPreferences | null
): {
  positivePatterns: PlaybookPatternEntry[];
  negativeExperiences: PlaybookPatternEntry[];
} {
  const cutoffMs = preferences?.learning_reset_at
    ? new Date(preferences.learning_reset_at).getTime()
    : 0;

  const filtered = observations.filter((o) => {
    if (cutoffMs > 0) {
      const t = new Date(o.created_at).getTime();
      if (!Number.isNaN(t) && t < cutoffMs) return false;
    }
    return true;
  });

  const activityMap = new Map(getAllActivities().map((a) => [a.id, a]));
  const groups = new Map<
    string,
    {
      activity: Activity;
      kind: 'theme' | 'mood' | 'time' | 'overall';
      value: string;
      label: string;
      rows: FeedbackObservation[];
    }
  >();

  const pushGroup = (
    act: Activity,
    kind: 'theme' | 'mood' | 'time' | 'overall',
    value: string,
    label: string,
    obs: FeedbackObservation
  ) => {
    const key = `${act.id}::${kind}::${value}`;
    if (!groups.has(key)) {
      groups.set(key, { activity: act, kind, value, label, rows: [] });
    }
    groups.get(key)!.rows.push(obs);
  };

  for (const obs of filtered) {
    const act = activityMap.get(obs.activity_id);
    if (!act) continue;
    pushGroup(act, 'overall', 'all', 'Overall', obs);
    if (obs.theme && obs.theme !== 'general') {
      const cleanTheme = obs.theme.replace('_', ' ');
      pushGroup(act, 'theme', obs.theme, `During ${cleanTheme}`, obs);
    }
    if (obs.mood) {
      pushGroup(act, 'mood', obs.mood, `When feeling ${obs.mood}`, obs);
    }
    if (obs.time_context) {
      pushGroup(act, 'time', obs.time_context, `During ${obs.time_context}`, obs);
    }
  }

  const positivePatterns: PlaybookPatternEntry[] = [];
  const negativeExperiences: PlaybookPatternEntry[] = [];

  for (const grp of groups.values()) {
    const est = computeBayesianEstimate(grp.rows);
    if (est.observationCount === 0) continue;

    const sufficientData = est.observationCount >= 3;
    const isNegative = est.discomfortCount > 0 || (est.noCount > est.helpfulCount && est.effectiveness < 0.45);

    const entry: PlaybookPatternEntry = {
      activity_id: grp.activity.id,
      activity_title: grp.activity.title,
      activity_type: grp.activity.type,
      context_kind: grp.kind,
      context_value: grp.value,
      context_label: grp.label,
      effectiveness: est.effectiveness,
      observationCount: est.observationCount,
      helpfulCount: est.helpfulCount,
      discomfortCount: est.discomfortCount,
      sufficientData,
      pattern_text:
        est.discomfortCount > 0
          ? `${grp.label}: ${grp.activity.title} — marked uncomfortable (${est.discomfortCount} of ${est.observationCount} sessions).`
          : `${grp.label}: ${grp.activity.title}. Reported helpful in ${est.helpfulCount} of ${est.observationCount} session${est.observationCount === 1 ? '' : 's'}${sufficientData ? '' : ' (early observation)'}.`,
    };

    if (isNegative) {
      if (grp.kind === 'overall') {
        negativeExperiences.push(entry);
      }
    } else if (est.helpfulCount > 0 || est.aLittleCount > 0) {
      positivePatterns.push(entry);
    }
  }

  // Prefer specific context entries over generic 'overall' duplicates when strong, sorted by observations then effectiveness
  positivePatterns.sort((a, b) => {
    const specificityA = a.context_kind === 'theme' ? 3 : a.context_kind === 'mood' ? 2 : a.context_kind === 'time' ? 1 : 0;
    const specificityB = b.context_kind === 'theme' ? 3 : b.context_kind === 'mood' ? 2 : b.context_kind === 'time' ? 1 : 0;
    if (b.effectiveness !== a.effectiveness) return b.effectiveness - a.effectiveness;
    if (b.observationCount !== a.observationCount) return b.observationCount - a.observationCount;
    return specificityB - specificityA;
  });

  negativeExperiences.sort((a, b) => b.discomfortCount - a.discomfortCount || a.effectiveness - b.effectiveness);

  return {
    positivePatterns: positivePatterns.slice(0, 12),
    negativeExperiences: negativeExperiences.slice(0, 8),
  };
}
