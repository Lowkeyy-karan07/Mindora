import { z } from 'zod';
import { Activity, Mood, UserPlaybookPreferences } from '@/types';
import { checkSafety, isUrgentNonDeferrableConcern } from '../safety';
import {
  executeGeminiJsonCall,
  resolveModelName,
  sanitizeForExternalAi,
} from '../ai/gemini';
import { recommend } from '../recommender';

const nightSummaryAiSchema = z.object({
  approved_summary: z.string().min(1).max(260),
  saved_context: z.string().max(260).nullable().optional(),
  next_step: z.string().max(220).nullable().optional(),
});

const NIGHT_SUMMARY_SYSTEM_PROMPT = `You are Mindora's quiet Night Mode helper for nonurgent late-night worries.
Extract a concise, concrete unresolved concern so the user can review and optionally park it until morning.
Rules:
- Keep wording very short, calm, practical, and non-clinical.
- Never claim that thought parking treats or cures insomnia.
- Never give medical, legal, or financial advice.
- Keep it brief so the user does not stay on screen for long conversation.

Return JSON ONLY:
{"approved_summary":"","saved_context":null,"next_step":null}`;

/**
 * Checks whether the given Date falls inside the user's configured sleep window
 * AND auto-suggest is opted in. Handles midnight wrap (e.g. 22 -> 6).
 */
export function isWithinSleepSchedule(
  preferences: Pick<
    UserPlaybookPreferences,
    'sleep_start_hour' | 'sleep_end_hour' | 'night_auto_suggest'
  > | null | undefined,
  now: Date = new Date()
): boolean {
  if (!preferences || !preferences.night_auto_suggest) return false;
  const start = preferences.sleep_start_hour;
  const end = preferences.sleep_end_hour;
  if (
    typeof start !== 'number' ||
    typeof end !== 'number' ||
    start < 0 ||
    start > 23 ||
    end < 0 ||
    end > 23 ||
    start === end
  ) {
    return false;
  }

  const hour = now.getHours();
  if (start < end) {
    return hour >= start && hour < end;
  }
  return hour >= start || hour < end;
}

function buildFallbackNightSummary(concern: string): {
  proposed_summary: string;
  proposed_context: string | null;
  proposed_next_step: string;
} {
  const cleaned = concern.trim().replace(/\s+/g, ' ');
  const firstClause = cleaned.split(/[.!?\n]/)[0]?.trim() || cleaned;
  const proposed_summary =
    firstClause.length > 160 ? `${firstClause.slice(0, 157)}...` : firstClause;

  const proposed_context =
    cleaned.length > firstClause.length + 3
      ? cleaned.slice(0, 220)
      : null;

  return {
    proposed_summary,
    proposed_context,
    proposed_next_step: 'Look at this for 10 quiet minutes in the morning instead of tonight.',
  };
}

export interface NightConcernPreparationResult {
  safety?: boolean;
  urgentOrUnsafe?: boolean;
  urgentReason?: string;
  raw_concern: string;
  proposed_summary: string;
  proposed_context: string | null;
  proposed_next_step: string | null;
  wind_down_activity: Activity | null;
  wind_down_reason: string | null;
  by: 'ai' | 'rules';
}

/**
 * Night Mode Step 1-4 + Step 6:
 * Runs safety & urgency gate FIRST (blocking parking for urgent/dangerous situations),
 * extracts concise editable concern summary (AI or deterministic manual fallback),
 * and recommends ONE short quiet wind-down exercise reusing Mindora's core recommender + Playbook.
 */
export async function prepareNightConcern(params: {
  concern: string;
  userId: string;
  mood?: Mood;
  timeoutMs?: number;
}): Promise<NightConcernPreparationResult> {
  const { concern, userId, mood = 'Anxious', timeoutMs = 6000 } = params;
  const trimmed = concern.trim();

  // Safety & urgent check FIRST
  const safetyRes = checkSafety(trimmed);
  if (safetyRes.triggered) {
    return {
      safety: true,
      urgentOrUnsafe: true,
      urgentReason:
        'Immediate human support matters right now. Mindora does not park safety-critical concerns for morning.',
      raw_concern: trimmed,
      proposed_summary: '',
      proposed_context: null,
      proposed_next_step: null,
      wind_down_activity: null,
      wind_down_reason: null,
      by: 'rules',
    };
  }

  if (isUrgentNonDeferrableConcern(trimmed)) {
    return {
      safety: false,
      urgentOrUnsafe: true,
      urgentReason:
        'This sounds urgent or potentially unsafe right now. Mindora will not automatically defer urgent situations until morning—please reach trusted people or local emergency/support services now.',
      raw_concern: trimmed,
      proposed_summary: '',
      proposed_context: null,
      proposed_next_step: null,
      wind_down_activity: null,
      wind_down_reason: null,
      by: 'rules',
    };
  }

  // Recommend ONE short quiet nighttime wind-down activity using existing recommender + Playbook
  const rec = await recommend(mood, trimmed, userId, {
    isNighttime: true,
    maxMinutes: 4,
    lowEffortOnly: true,
    discreetOnly: true,
  });
  const candidates = [
    ...(rec.plan?.now ? [rec.plan.now] : []),
    ...(rec.plan?.next || []),
  ];
  const preferredNightCandidate =
    candidates.find((c) => c.reason.includes('Reported helpful')) ||
    candidates.find(
      (c) =>
        (c.activity.target_themes || []).includes('sleep') ||
        (c.activity.emotional_needs || []).includes('rest')
    ) ||
    candidates[0] ||
    null;

  const windDownAct = preferredNightCandidate?.activity || null;
  const windDownReason =
    preferredNightCandidate?.reason ||
    (windDownAct ? 'Short low-stimulation practice to help you step away from screens tonight.' : null);

  const fallback = buildFallbackNightSummary(trimmed);

  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;
  if (isDemoMode || !apiKey || apiKey.trim() === '') {
    return {
      raw_concern: trimmed,
      proposed_summary: fallback.proposed_summary,
      proposed_context: fallback.proposed_context,
      proposed_next_step: fallback.proposed_next_step,
      wind_down_activity: windDownAct,
      wind_down_reason: windDownReason,
      by: 'rules',
    };
  }

  try {
    const sanitized = sanitizeForExternalAi(trimmed.slice(0, 800));
    const aiRes = await executeGeminiJsonCall({
      contents: JSON.stringify({ night_concern: sanitized }),
      systemInstruction: NIGHT_SUMMARY_SYSTEM_PROMPT,
      model: resolveModelName(process.env.GEMINI_MODEL),
      timeoutMs,
      temperature: 0.4,
      maxOutputTokens: 512,
    });

    if (aiRes.success) {
      const parsed = nightSummaryAiSchema.safeParse(aiRes.data);
      if (
        parsed.success &&
        !checkSafety(parsed.data.approved_summary).triggered &&
        !checkSafety(parsed.data.next_step || '').triggered
      ) {
        return {
          raw_concern: trimmed,
          proposed_summary: parsed.data.approved_summary.trim(),
          proposed_context: parsed.data.saved_context ? parsed.data.saved_context.trim() : null,
          proposed_next_step: parsed.data.next_step ? parsed.data.next_step.trim() : null,
          wind_down_activity: windDownAct,
          wind_down_reason: windDownReason,
          by: 'ai',
        };
      }
    }
  } catch {
    // Fall back gracefully below
  }

  return {
    raw_concern: trimmed,
    proposed_summary: fallback.proposed_summary,
    proposed_context: fallback.proposed_context,
    proposed_next_step: fallback.proposed_next_step,
    wind_down_activity: windDownAct,
    wind_down_reason: windDownReason,
    by: 'rules',
  };
}
