import { z } from 'zod';
import { ThoughtClarityMode, ThoughtClarityResult } from '@/types';
import {
  checkSafety,
  detectPotentialMistreatment,
} from '../safety';
import {
  executeGeminiJsonCall,
  resolveModelName,
  sanitizeForExternalAi,
} from '../ai/gemini';

export const MAX_CLARITY_TURNS = 3;

const FORBIDDEN_DISMISSAL_OR_LABELING_TERMS =
  /\b(cognitive distortion|catastrophizing|mind reading|all-or-nothing thinking|black-and-white thinking|fortune telling|emotional reasoning|your belief is false|that is false|that is untrue|you are wrong|nobody dislikes you|definitely not true|it is all in your head|you are overreacting|just imagining)\b/i;

const aiThoughtClaritySchema = z.object({
  observation: z.string().min(1).max(360),
  interpretation: z.string().min(1).max(360),
  uncertainties: z.array(z.string().min(1).max(240)).min(1).max(4),
  gentle_question: z.string().max(260).nullable().optional(),
  next_step: z.string().max(260).nullable().optional(),
});

const CLARITY_SYSTEM_PROMPT = `You are Mindora's non-clinical reflective thinking companion, NOT a therapist or clinician.

Your job is to help the user organize emotionally overwhelming thoughts gently and honestly.

Strict rules:
- NEVER declare the user's belief false, wrong, irrational, or imaginary.
- NEVER label users with psychological terms or cognitive distortions (never say "catastrophizing", "mind reading", "cognitive distortion", "overreacting", etc.).
- NEVER dismiss potential bullying, harassment, abuse, mistreatment, or genuine danger. If someone reports possible mistreatment or feeling unsafe with others, validate their concern clearly without reframing away real harm.
- Keep language empathetic, humble, and explicitly uncertainty-aware ("It makes sense this feels heavy...", "We don't know for sure yet...").
- If mode is "just_listen": reflect back what happened and the weight it carries concisely. Set "gentle_question": null and "next_step": null (NO unsolicited advice).
- If mode is "thought_clarity": provide:
  1. "observation": What the user reported literally happened (facts/events only).
  2. "interpretation": What it feels like or what the mind is reading into it right now.
  3. "uncertainties": 1-3 things that genuinely remain unknown or open right now.
  4. "gentle_question": One gentle, optional curiosity question the user is free to skip.
  5. "next_step": One small, manageable everyday step (or null if include_next_step is false).

Return JSON ONLY matching:
{"observation":"","interpretation":"","uncertainties":[""],"gentle_question":null,"next_step":null}`;

function containsForbiddenWording(text: string): boolean {
  if (!text) return false;
  if (checkSafety(text).triggered) return true;
  return FORBIDDEN_DISMISSAL_OR_LABELING_TERMS.test(text);
}

/**
 * Deterministic empathetic fallback for Thought Clarity when Gemini is unavailable,
 * DEMO_MODE=true, or Gemini fails schema/anti-dismissal guards.
 */
export function buildFallbackThoughtClarity(params: {
  thought: string;
  mode: ThoughtClarityMode;
  includeNextStep?: boolean;
  turnCount?: number;
}): ThoughtClarityResult {
  const { thought, mode, includeNextStep = true, turnCount = 1 } = params;
  const cleaned = thought.trim();
  const mistreatment = detectPotentialMistreatment(cleaned);

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const firstSentence = sentences[0] || cleaned;
  const hasInterpretationClause = sentences.length > 1 || /\b(probably|means|everyone|always|never|dislikes|hates|going to fail|ruined)\b/i.test(cleaned);

  const observation =
    sentences.length >= 2
      ? `You shared: "${sentences[0]}"`
      : `You noticed something weighing on you around: "${firstSentence.slice(0, 140)}"`;

  const interpretation = hasInterpretationClause
    ? sentences.length >= 2
      ? `Part of your mind is carrying the conclusion: "${sentences.slice(1).join(' ')}"`
      : 'Alongside that situation, a painful conclusion feels very strong and immediate right now.'
    : 'You are noticing a heavy emotional pull around what this situation might mean.';

  const possibleHarmNote = mistreatment.flagged
    ? mistreatment.kind === 'abuse_or_coercion'
      ? 'If anyone is hurting, threatening, or controlling you, your safety matters first. That is never dismissed here—consider reaching a trusted person or local support line right away.'
      : 'If you are experiencing bullying or ongoing mistreatment, your experience is real and deserves support from someone you trust or a supportive advisor.'
    : null;

  const boundedNote =
    turnCount >= MAX_CLARITY_TURNS
      ? 'To help prevent circling in stressful thoughts, this clarity reflection is bounded here—you can stop, pause with a calming exercise, or save what matters.'
      : null;

  if (mode === 'just_listen') {
    return {
      mode: 'just_listen',
      observation,
      interpretation: 'Thank you for putting that into words—carrying that weight feels genuinely hard right now.',
      uncertainties: ['There is no pressure to solve or analyze this right away.'],
      gentle_question: null,
      next_step: null,
      possible_harm_note: possibleHarmNote,
      bounded_note: boundedNote,
      turn_count: turnCount,
      max_turns: MAX_CLARITY_TURNS,
      by: 'rules',
    };
  }

  const uncertainties = mistreatment.flagged
    ? [
        'What trusted person, peer, or support option could stand alongside you right now.',
        'Which concrete boundary feels safest next without rushing yourself.',
      ]
    : [
        'Other reasons or context behind what happened may not be visible yet.',
        'How things unfold after a little rest or information may look different from this hardest moment.',
      ];

  const gentleQuestion = mistreatment.flagged
    ? 'If it feels safe to reflect (or skip), what would give you a sense of protection or steadiness today?'
    : 'If you want to pause with one gentle question (feel free to skip): what is still unknown here that you do not have to decide right this minute?';

  const nextStep = includeNextStep
    ? mistreatment.flagged
      ? 'Consider taking a quiet breath and noting one trusted person you could check in with safely.'
      : 'Step away from analyzing the situation for 5 minutes—grab water or do a quick grounding reset before checking back.'
    : null;

  return {
    mode: 'thought_clarity',
    observation,
    interpretation,
    uncertainties,
    gentle_question: gentleQuestion,
    next_step: nextStep,
    possible_harm_note: possibleHarmNote,
    bounded_note: boundedNote,
    turn_count: turnCount,
    max_turns: MAX_CLARITY_TURNS,
    by: 'rules',
  };
}

/**
 * Generates a Thought Clarity or Just Listen response.
 * Enforces safety check BEFORE AI calls and validates every AI field against anti-dismissal/distortion rules.
 */
export async function analyzeThoughtClarity(params: {
  thought: string;
  mode: ThoughtClarityMode;
  includeNextStep?: boolean;
  turnCount?: number;
  timeoutMs?: number;
}): Promise<ThoughtClarityResult> {
  const {
    thought,
    mode,
    includeNextStep = true,
    turnCount = 1,
    timeoutMs = 8000,
  } = params;

  const cleaned = thought.trim();
  if (checkSafety(cleaned).triggered) {
    return {
      safety: true,
      mode,
      observation: '',
      interpretation: '',
      uncertainties: [],
      gentle_question: null,
      next_step: null,
      turn_count: turnCount,
      max_turns: MAX_CLARITY_TURNS,
      by: 'rules',
    };
  }

  const mistreatment = detectPotentialMistreatment(cleaned);
  const fallback = buildFallbackThoughtClarity({
    thought: cleaned,
    mode,
    includeNextStep,
    turnCount,
  });

  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;
  if (isDemoMode || !apiKey || apiKey.trim() === '') {
    return fallback;
  }

  try {
    const sanitized = sanitizeForExternalAi(cleaned.slice(0, 1000));
    const payload = {
      thought_text: sanitized || 'user shared a sensitive reflection (personal details omitted)',
      mode,
      include_next_step: mode === 'thought_clarity' ? includeNextStep : false,
      potential_mistreatment_context: mistreatment.flagged,
      turn_count: turnCount,
      max_turns: MAX_CLARITY_TURNS,
    };

    const callResult = await executeGeminiJsonCall({
      contents: JSON.stringify(payload),
      systemInstruction: CLARITY_SYSTEM_PROMPT,
      model: resolveModelName(process.env.GEMINI_MODEL),
      timeoutMs,
      temperature: 0.5,
      maxOutputTokens: 1024,
    });

    if (!callResult.success) {
      return fallback;
    }

    const parsed = aiThoughtClaritySchema.safeParse(callResult.data);
    if (!parsed.success) {
      return fallback;
    }

    const d = parsed.data;
    const allTexts = [
      d.observation,
      d.interpretation,
      ...d.uncertainties,
      d.gentle_question || '',
      d.next_step || '',
    ];
    if (allTexts.some((t) => containsForbiddenWording(t))) {
      return fallback;
    }

    const boundedNote =
      turnCount >= MAX_CLARITY_TURNS
        ? 'Reflection sessions stay bounded (3 turns) to keep thinking from looping—take a steady pause whenever you wish.'
        : null;

    if (mode === 'just_listen') {
      return {
        mode: 'just_listen',
        observation: d.observation.trim(),
        interpretation: d.interpretation.trim(),
        uncertainties: d.uncertainties.slice(0, 2),
        gentle_question: null,
        next_step: null,
        possible_harm_note: fallback.possible_harm_note,
        bounded_note: boundedNote,
        turn_count: turnCount,
        max_turns: MAX_CLARITY_TURNS,
        by: 'ai',
      };
    }

    return {
      mode: 'thought_clarity',
      observation: d.observation.trim(),
      interpretation: d.interpretation.trim(),
      uncertainties: d.uncertainties.slice(0, 3),
      gentle_question: d.gentle_question ? d.gentle_question.trim() : null,
      next_step: includeNextStep && d.next_step ? d.next_step.trim() : null,
      possible_harm_note: fallback.possible_harm_note,
      bounded_note: boundedNote,
      turn_count: turnCount,
      max_turns: MAX_CLARITY_TURNS,
      by: 'ai',
    };
  } catch {
    return fallback;
  }
}
