import { z } from 'zod';
import {
  INTENSITIES,
  ManualConcernInput,
  NEEDS,
  ScenarioConcern,
  THEMES,
  URGENCIES,
} from '@/types';

export const SCENARIO_THEMES_WITH_UNKNOWN = [...THEMES, 'unknown'] as const;
export const CONCERN_STATUSES = ['active', 'historical', 'resolved'] as const;

export const priorityOverrideValueSchema = z.union([
  z.enum(['high', 'medium', 'low']),
  z.number().min(0).max(100),
]);

const nullableFactorSchema = z.number().min(0).max(10).nullable().optional();

export const scenarioConcernAiSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  title: z.string().min(1).max(120),
  theme: z.enum(SCENARIO_THEMES_WITH_UNKNOWN).catch('unknown'),
  description: z.string().max(300).optional().default(''),
  status: z.enum(CONCERN_STATUSES).optional().default('active'),
  intensity: nullableFactorSchema.transform((v) => v ?? null),
  urgency: nullableFactorSchema.transform((v) => v ?? null),
  functional_impact: nullableFactorSchema.transform((v) => v ?? null),
  persistence: nullableFactorSchema.transform((v) => v ?? null),
  needs: z.array(z.enum(NEEDS)).max(4).optional().default([]),
  constraints: z.array(z.string().max(80)).max(6).optional().default([]),
  supporting_text: z.string().max(220).nullable().optional().default(null),
  uncertainty: z.string().max(200).nullable().optional().default(null),
});

export const aiUnderstandingSchema = z.object({
  main_concern: z.string().max(300).optional(),
  urgency: z.enum(URGENCIES).optional(),
  intensity: z.enum(INTENSITIES).optional(),
  time_context: z.string().max(120).optional().default(''),
  constraints: z.array(z.string().max(100)).max(10).optional().default([]),
  what_not_to_suggest: z.array(z.string().max(100)).max(10).optional().default([]),
  need: z.enum(NEEDS).optional(),
  is_nighttime: z.boolean().optional(),
  environment_hint: z
    .enum(['any', 'quiet_discreet', 'home_private', 'work_study', 'outdoors'])
    .optional(),
  concerns: z.array(scenarioConcernAiSchema).max(6).optional(),
});

export const manualConcernInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  theme: z.enum(SCENARIO_THEMES_WITH_UNKNOWN).optional(),
  description: z.string().trim().max(300).optional(),
  status: z.enum(CONCERN_STATUSES).optional(),
  intensity: nullableFactorSchema,
  urgency: nullableFactorSchema,
  functional_impact: nullableFactorSchema,
  persistence: nullableFactorSchema,
  priority_override: priorityOverrideValueSchema.nullable().optional(),
});

function slugifyConcernId(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || 'concern';
}

function normalizeTitleTokens(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2)
  );
}

function areConcernsLikelyDuplicate(a: ScenarioConcern, b: ScenarioConcern): boolean {
  const normA = a.title.trim().toLowerCase();
  const normB = b.title.trim().toLowerCase();
  if (normA === normB) return true;

  const sameTheme = a.theme !== 'unknown' && a.theme === b.theme;
  const tokensA = normalizeTitleTokens(`${a.title} ${a.description || ''}`);
  const tokensB = normalizeTitleTokens(`${b.title} ${b.description || ''}`);
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  const jaccard = union > 0 ? overlap / union : 0;

  if (jaccard >= 0.6) return true;
  if (sameTheme && overlap >= 1 && a.status === b.status) {
    // Same concrete theme AND shared key term across title/description
    return true;
  }
  return false;
}

export function normalizeManualConcerns(
  manualConcerns: ManualConcernInput[] = []
): ScenarioConcern[] {
  return manualConcerns
    .filter((m) => m.title && m.title.trim().length > 0)
    .map((m, idx) => ({
      id: `manual-${slugifyConcernId(m.title)}-${idx + 1}`,
      title: m.title.trim(),
      theme: m.theme ?? 'unknown',
      description: m.description?.trim() || m.title.trim(),
      status: m.status ?? 'active',
      intensity: m.intensity ?? null,
      urgency: m.urgency ?? null,
      functional_impact: m.functional_impact ?? null,
      persistence: m.persistence ?? null,
      needs: [],
      constraints: [],
      supporting_text: m.title.trim(),
      uncertainty:
        m.intensity == null &&
        m.urgency == null &&
        m.functional_impact == null &&
        m.persistence == null
          ? 'User-added concern; numeric factor ratings not yet provided.'
          : null,
      priority:
        m.priority_override !== undefined && m.priority_override !== null
          ? {
              score: null,
              effective_score: 50,
              is_provisional: true,
              missing_factors: [],
              known_factor_weight: 0,
              user_override: m.priority_override,
              rationale: 'Pending calculation.',
              formula_version: 'phase2_v1',
            }
          : undefined,
      source: 'user' as const,
    }));
}

/**
 * Merges concerns from AI/rules extraction and manual inputs, removing duplicate concerns
 * while keeping distinct themes/titles and preserving explicit user priority overrides.
 */
export function mergeAndDeduplicateConcerns(
  extracted: ScenarioConcern[],
  manual: ScenarioConcern[] = []
): ScenarioConcern[] {
  const merged: ScenarioConcern[] = [];

  const pushUnique = (candidate: ScenarioConcern) => {
    const existingIdx = merged.findIndex((c) => areConcernsLikelyDuplicate(c, candidate));
    if (existingIdx === -1) {
      merged.push(candidate);
      return;
    }

    const existing = merged[existingIdx];
    // Merge higher-detail or user-supplied overrides conservatively without inventing factors
    merged[existingIdx] = {
      ...existing,
      status: candidate.source === 'user' ? candidate.status : existing.status,
      intensity: existing.intensity ?? candidate.intensity,
      urgency: existing.urgency ?? candidate.urgency,
      functional_impact: existing.functional_impact ?? candidate.functional_impact,
      persistence: existing.persistence ?? candidate.persistence,
      needs: Array.from(new Set([...existing.needs, ...candidate.needs])),
      constraints: Array.from(new Set([...existing.constraints, ...candidate.constraints])),
      supporting_text: existing.supporting_text || candidate.supporting_text,
      priority: candidate.priority?.user_override != null ? candidate.priority : existing.priority,
      source: existing.source ?? candidate.source,
    };
  };

  for (const c of extracted) pushUnique(c);
  for (const m of manual) pushUnique(m);

  return merged.map((c, idx) => ({
    ...c,
    id: c.id || `${slugifyConcernId(c.title)}-${idx + 1}`,
  }));
}
