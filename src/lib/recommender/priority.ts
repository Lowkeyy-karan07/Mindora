import {
  PriorityFactorName,
  PriorityOverrideValue,
  ScenarioConcern,
  ScenarioPriority,
} from '@/types';

export const PRIORITY_WEIGHTS = {
  intensity: 0.35,
  urgency: 0.30,
  functional_impact: 0.25,
  persistence: 0.10,
} as const;

const FACTOR_KEYS: PriorityFactorName[] = [
  'intensity',
  'urgency',
  'functional_impact',
  'persistence',
];

function clampFactor(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return null;
  }
  return Math.max(0, Math.min(10, Math.round(value * 10) / 10));
}

export function resolveOverrideScore(
  override: PriorityOverrideValue | null | undefined
): number | null {
  if (override === null || override === undefined) {
    return null;
  }
  if (typeof override === 'number' && !Number.isNaN(override)) {
    return Math.max(0, Math.min(100, Math.round(override * 10) / 10));
  }
  switch (override) {
    case 'high':
      return 92;
    case 'medium':
      return 55;
    case 'low':
      return 20;
    default:
      return null;
  }
}

/**
 * Computes deterministic heuristic priority score for a single concern.
 * Formula: Priority = 10 * (0.35*Intensity + 0.30*Urgency + 0.25*FunctionalImpact + 0.10*Persistence).
 * Never fabricates missing factors; marks missing factor scores explicitly as provisional.
 * Engineering heuristic only — not a validated clinical assessment, and strictly separate from crisis detection.
 */
export function calculateConcernPriority(
  concern: Pick<
    ScenarioConcern,
    'status' | 'intensity' | 'urgency' | 'functional_impact' | 'persistence'
  >,
  userOverride?: PriorityOverrideValue | null
): ScenarioPriority {
  if (concern.status === 'resolved' || concern.status === 'historical') {
    return {
      score: 0,
      effective_score: 0,
      is_provisional: false,
      missing_factors: [],
      known_factor_weight: 1,
      user_override: userOverride ?? null,
      rationale:
        concern.status === 'resolved'
          ? 'Marked resolved; excluded from active intervention priority.'
          : 'Historical context only; kept for awareness without active intervention priority.',
      formula_version: 'phase2_v1',
    };
  }

  const values: Record<PriorityFactorName, number | null> = {
    intensity: clampFactor(concern.intensity),
    urgency: clampFactor(concern.urgency),
    functional_impact: clampFactor(concern.functional_impact),
    persistence: clampFactor(concern.persistence),
  };

  const missing: PriorityFactorName[] = [];
  let weightedSum = 0;
  let knownWeight = 0;

  for (const key of FACTOR_KEYS) {
    const val = values[key];
    const weight = PRIORITY_WEIGHTS[key];
    if (val === null) {
      missing.push(key);
    } else {
      weightedSum += weight * val;
      knownWeight += weight;
    }
  }

  knownWeight = Math.round(knownWeight * 100) / 100;
  const overrideScore = resolveOverrideScore(userOverride);

  if (knownWeight === 0) {
    const effective = overrideScore !== null ? overrideScore : 45;
    return {
      score: null,
      effective_score: effective,
      is_provisional: true,
      missing_factors: missing,
      known_factor_weight: 0,
      user_override: userOverride ?? null,
      rationale:
        overrideScore !== null
          ? `User priority override applied (${String(userOverride)}); no factor ratings provided yet.`
          : 'Provisional: no intensity, urgency, impact, or persistence signals provided yet.',
      formula_version: 'phase2_v1',
    };
  }

  const rawOrNormalized =
    missing.length === 0
      ? 10 * weightedSum
      : 10 * (weightedSum / knownWeight);
  const roundedScore = Math.round(rawOrNormalized * 10) / 10;
  const isProvisional = missing.length > 0;
  const effective = overrideScore !== null ? overrideScore : roundedScore;

  const missingNote =
    missing.length > 0
      ? ` Provisional (${missing.join(', ')} not stated).`
      : '';
  const overrideNote =
    overrideScore !== null
      ? ` User priority override: ${String(userOverride)} (${overrideScore}).`
      : '';

  return {
    score: roundedScore,
    effective_score: effective,
    is_provisional: isProvisional,
    missing_factors: missing,
    known_factor_weight: knownWeight,
    user_override: userOverride ?? null,
    rationale: `Computed from ${FACTOR_KEYS.filter((k) => values[k] !== null).join(', ')}.${missingNote}${overrideNote}`.trim(),
    formula_version: 'phase2_v1',
  };
}

/**
 * Scores, applies optional user priority overrides, and sorts active concerns before resolved/historical ones.
 */
export function scoreAndRankConcerns(
  concerns: ScenarioConcern[],
  overrides: Record<string, PriorityOverrideValue> = {}
): ScenarioConcern[] {
  const scored = concerns.map((concern) => {
    const override =
      overrides[concern.id] ??
      overrides[concern.title.toLowerCase()] ??
      concern.priority?.user_override ??
      null;
    const priority = calculateConcernPriority(concern, override);

    const uncertaintyParts: string[] = [];
    if (concern.uncertainty) {
      uncertaintyParts.push(concern.uncertainty);
    }
    if (
      priority.is_provisional &&
      priority.missing_factors.length > 0 &&
      !concern.uncertainty?.toLowerCase().includes('missing') &&
      !concern.uncertainty?.toLowerCase().includes('not stated')
    ) {
      uncertaintyParts.push(
        `Missing factor details: ${priority.missing_factors.join(', ')}`
      );
    }

    return {
      ...concern,
      priority,
      uncertainty:
        uncertaintyParts.length > 0 ? uncertaintyParts.join(' · ') : null,
    };
  });

  return [...scored].sort((a, b) => {
    const aActive = a.status === 'active' ? 1 : 0;
    const bActive = b.status === 'active' ? 1 : 0;
    if (aActive !== bActive) {
      return bActive - aActive;
    }
    return (b.priority?.effective_score ?? 0) - (a.priority?.effective_score ?? 0);
  });
}
