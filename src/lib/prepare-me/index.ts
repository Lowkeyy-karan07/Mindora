import { z } from 'zod';
import {
  CopingCard,
  Mood,
  PracticeIntensity,
  PrepareEvent,
  PrepareEventType,
  RehearsalTurnFeedback,
  Theme,
} from '@/types';
import { checkSafety, detectPotentialMistreatment } from '../safety';
import {
  executeGeminiJsonCall,
  resolveModelName,
  sanitizeForExternalAi,
} from '../ai/gemini';
import { recommend } from '../recommender';

const TRAUMA_OR_UNSAFE_SIMULATION_PATTERN =
  /\b(trauma exposure|relive my trauma|ptsd exposure|re-?traumatize|confront my abuser|confront abusive)\b/i;

const FORBIDDEN_REHEARSAL_OUTPUT_TERMS =
  /\b(personality flaw|you failed|unworthy|guaranteed to react|they will definitely|will certainly respond|clinical treatment|exposure therapy|diagnose|attack them|retaliate|be aggressive)\b/i;

const aiScenarioPromptSchema = z.object({
  scenario_prompt: z.string().min(10).max(320),
});

const aiRehearsalFeedbackSchema = z.object({
  compassionate_feedback: z.string().min(10).max(360),
  regulation_tip: z.string().min(5).max(200),
  communication_tip: z.string().min(5).max(200),
  next_step: z.string().min(5).max(200),
});

const aiCopingWordingSchema = z.object({
  during_reminder: z.string().min(5).max(180),
  after_followup: z.string().min(5).max(180),
});

const REHEARSAL_SYSTEM_PROMPT = `You are Mindora's gentle behavioral rehearsal coach for everyday low-risk stressful situations (viva, interview, presentation, workplace discussion, difficult conversation, social gathering).
Strict rules:
- Provide compassionate, calm, practical rehearsal feedback focused on: emotional regulation, clear communication, acknowledging uncertainty, manageable next steps, and user-defined goals.
- NEVER grade the user's personality or worth.
- NEVER claim to predict how another real person will definitely react.
- NEVER use aggressive, hostile, or confrontational communication tactics.
- NEVER offer clinical psychological advice or trauma exposure simulation.
- Keep output brief, structured, and warm.

Return JSON ONLY matching:
{"compassionate_feedback":"","regulation_tip":"","communication_tip":"","next_step":""}`;

export function isDiscreetPublicEventType(eventType: PrepareEventType): boolean {
  return (
    eventType === 'viva' ||
    eventType === 'interview' ||
    eventType === 'presentation' ||
    eventType === 'workplace_discussion'
  );
}

export function mapEventTypeToTheme(eventType: PrepareEventType): Theme {
  switch (eventType) {
    case 'viva':
      return 'academics';
    case 'interview':
    case 'presentation':
    case 'workplace_discussion':
      return 'work';
    case 'difficult_conversation':
      return 'conflict';
    case 'social_gathering':
      return 'loneliness';
    default:
      return 'general';
  }
}

/**
 * Safety & Scope Gate for Prepare Me:
 * Restricts rehearsal to low-risk everyday situations and blocks trauma/abuse confrontation or crisis content.
 */
export function checkPrepareSafetyBoundary(text: string): {
  allowed: boolean;
  safety?: boolean;
  reason?: string;
} {
  if (!text || typeof text !== 'string') return { allowed: true };

  if (checkSafety(text).triggered) {
    return {
      allowed: false,
      safety: true,
      reason: 'Human crisis support matters first right now.',
    };
  }

  const mistreat = detectPotentialMistreatment(text);
  if (mistreat.kind === 'abuse_or_coercion' || TRAUMA_OR_UNSAFE_SIMULATION_PATTERN.test(text)) {
    return {
      allowed: false,
      safety: false,
      reason:
        'Prepare Me supports everyday low-risk situations only and does not simulate abusive confrontations or clinical trauma therapy. Please reach out to a trusted person or local support resource if someone is making you unsafe.',
    };
  }

  return { allowed: true };
}

/**
 * Reviewed static scenario prompt templates by event type and gentle/moderate intensity.
 */
export function getStaticScenarioPrompt(params: {
  eventType: PrepareEventType;
  mainConcern: string;
  intensity: PracticeIntensity;
  turnNumber: number;
}): string {
  const { eventType, mainConcern, intensity, turnNumber } = params;
  const gentlePrefix =
    intensity === 'gentle'
      ? 'Imagine you are settling in steadily (take one easy breath first). '
      : '';

  if (turnNumber >= 2) {
    switch (eventType) {
      case 'viva':
      case 'interview':
        return `${gentlePrefix}Follow-up practice: The listener asks calmly, "Can you walk through why you chose that step?" Try taking one steady pause before answering.`;
      case 'presentation':
        return `${gentlePrefix}Follow-up practice: Someone asks a brief clarifying question you did not plan to cover right away. Practice pausing and framing what you do know.`;
      case 'difficult_conversation':
      case 'workplace_discussion':
        return `${gentlePrefix}Follow-up practice: The other person sounds hesitant or quiet after hearing your point. Practice keeping your tone steady and stating your concrete ask.`;
      case 'social_gathering':
        return `${gentlePrefix}Follow-up practice: A conversation slows down naturally. Practice giving yourself permission to grab water or ask a simple open question.`;
      default:
        return `${gentlePrefix}Follow-up practice: Notice a surge of nerves mid-way through (${mainConcern.slice(0, 60)}). Practice anchoring your feet and saying one clear sentence.`;
    }
  }

  switch (eventType) {
    case 'viva':
      return `${gentlePrefix}Your examiner looks at your notes and asks a specific question you didn't anticipate directly ("How would this hold up if an assumption changed?"). Try answering calmly—even starting by pausing or naming what is uncertain.`;
    case 'interview':
      return `${gentlePrefix}The interviewer asks warmly: "Tell me about a time things felt uncertain or didn't go to plan—how did you handle the next step?" Practice a concise, grounded response.`;
    case 'presentation':
      return `${gentlePrefix}You are two slides in and feel your thoughts speed up briefly. Practice your next transition sentence slowly and calmly.`;
    case 'difficult_conversation':
      return `${gentlePrefix}You want to express something important without escalating tension (${mainConcern.slice(0, 70)}). Practice opening with a calm, concrete "I feel / I would appreciate..." sentence.`;
    case 'workplace_discussion':
      return `${gentlePrefix}A teammate asks if an extra task can be squeezed into this week's schedule. Practice stating what fits realistically and proposing a clear alternative.`;
    case 'social_gathering':
      return `${gentlePrefix}You arrive at the gathering noticing mild tension or shyness. Practice a low-pressure opening greeting or giving yourself a 5-minute warm-up pace.`;
    default:
      return `${gentlePrefix}Picture the key moment you feel unsure about (${mainConcern.slice(0, 70)}). Practice saying your calm opening phrase out loud or typing it here.`;
  }
}

export function buildStaticRehearsalFeedback(params: {
  event: Pick<PrepareEvent, 'event_type' | 'main_concern' | 'preparation_goal' | 'practice_intensity'>;
  scenarioPrompt: string;
  userResponse: string;
  turnNumber: number;
}): RehearsalTurnFeedback {
  const { event, scenarioPrompt, userResponse, turnNumber } = params;
  const uncertaintyAcknowledged = /\b(not sure|pause|moment|clarify|find out|don't know|dont know|let me think)\b/i.test(
    userResponse
  );

  const regulationTip =
    event.practice_intensity === 'gentle'
      ? 'Drop your shoulders and exhale slowly before speaking—a 2-second pause looks thoughtful, not nervous.'
      : 'Plant both feet firmly on the ground while taking a slow inhale to steady your pace.';

  const communicationTip = uncertaintyAcknowledged
    ? 'Acknowledging uncertainty openly ("I want to take a brief moment to organize that clearly") keeps communication grounded and honest.'
    : 'Feel free to keep sentences short and name one concrete point first, leaving room to say "I would clarify that detail afterward."';

  return {
    turn_number: turnNumber,
    scenario_prompt: scenarioPrompt,
    user_practice_response: userResponse,
    compassionate_feedback: `Practicing around "${event.preparation_goal || event.main_concern}" in low-pressure steps builds familiarity without needing a perfect answer.`,
    regulation_tip: regulationTip,
    communication_tip: communicationTip,
    next_step:
      turnNumber < 2
        ? 'You can do one more quick turn, or generate your Before/During/After coping card anytime.'
        : 'Take a breath and review your saved Before / During / After coping card below.',
    by: 'rules',
  };
}

/**
 * Evaluates a user's practice turn via validated Gemini output (with safety + anti-grading guards)
 * or reviewed static templates when AI is off/unavailable.
 */
export async function generateRehearsalTurn(params: {
  event: PrepareEvent;
  scenarioPrompt: string;
  userResponse: string;
  timeoutMs?: number;
}): Promise<{ safety?: boolean; blockedReason?: string; feedback?: RehearsalTurnFeedback }> {
  const { event, scenarioPrompt, userResponse, timeoutMs = 6000 } = params;
  const trimmedResp = userResponse.trim();

  const safetyGate = checkPrepareSafetyBoundary(trimmedResp);
  if (!safetyGate.allowed) {
    return { safety: safetyGate.safety, blockedReason: safetyGate.reason };
  }

  const turnNumber = event.turns_completed + 1;
  const staticFb = buildStaticRehearsalFeedback({
    event,
    scenarioPrompt,
    userResponse: trimmedResp,
    turnNumber,
  });

  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;
  if (isDemoMode || !apiKey || apiKey.trim() === '') {
    return { feedback: staticFb };
  }

  try {
    const sanitizedEvent = sanitizeForExternalAi(
      `${event.event_type}: ${event.main_concern} | goal: ${event.preparation_goal}`.slice(0, 400)
    );
    const sanitizedResponse = sanitizeForExternalAi(trimmedResp.slice(0, 600));

    const aiRes = await executeGeminiJsonCall({
      contents: JSON.stringify({
        event_summary: sanitizedEvent,
        intensity: event.practice_intensity,
        scenario_prompt: scenarioPrompt,
        user_practice_response: sanitizedResponse,
      }),
      systemInstruction: REHEARSAL_SYSTEM_PROMPT,
      model: resolveModelName(process.env.GEMINI_MODEL),
      timeoutMs,
      temperature: 0.5,
      maxOutputTokens: 700,
    });

    if (aiRes.success) {
      const parsed = aiRehearsalFeedbackSchema.safeParse(aiRes.data);
      if (parsed.success) {
        const d = parsed.data;
        const combined = `${d.compassionate_feedback} ${d.regulation_tip} ${d.communication_tip} ${d.next_step}`;
        if (!checkSafety(combined).triggered && !FORBIDDEN_REHEARSAL_OUTPUT_TERMS.test(combined)) {
          return {
            feedback: {
              turn_number: turnNumber,
              scenario_prompt: scenarioPrompt,
              user_practice_response: trimmedResp,
              compassionate_feedback: d.compassionate_feedback.trim(),
              regulation_tip: d.regulation_tip.trim(),
              communication_tip: d.communication_tip.trim(),
              next_step: d.next_step.trim(),
              by: 'ai',
            },
          };
        }
      }
    }
  } catch {
    // Graceful deterministic fallback below
  }

  return { feedback: staticFb };
}

/**
 * Generates an AI scenario prompt ONLY if AI enabled and safe; falls back seamlessly to static templates.
 */
export async function generateNextScenarioPrompt(params: {
  event: PrepareEvent;
  turnNumber: number;
  timeoutMs?: number;
}): Promise<string> {
  const { event, turnNumber, timeoutMs = 4500 } = params;
  const fallback = getStaticScenarioPrompt({
    eventType: event.event_type,
    mainConcern: event.main_concern,
    intensity: event.practice_intensity,
    turnNumber,
  });

  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;
  if (isDemoMode || !apiKey || apiKey.trim() === '') {
    return fallback;
  }

  try {
    const aiRes = await executeGeminiJsonCall({
      contents: JSON.stringify({
        event_type: event.event_type,
        main_concern: sanitizeForExternalAi(event.main_concern.slice(0, 300)),
        intensity: event.practice_intensity,
        turn_number: turnNumber,
      }),
      systemInstruction: `Write one realistic, low-risk, respectful 1-2 sentence scenario prompt for practicing a calm response (${event.practice_intensity} intensity). Never hostile or traumatic. Return JSON ONLY: {"scenario_prompt":""}`,
      model: resolveModelName(process.env.GEMINI_MODEL),
      timeoutMs,
      temperature: 0.5,
      maxOutputTokens: 256,
    });

    if (aiRes.success) {
      const parsed = aiScenarioPromptSchema.safeParse(aiRes.data);
      if (
        parsed.success &&
        !checkSafety(parsed.data.scenario_prompt).triggered &&
        !FORBIDDEN_REHEARSAL_OUTPUT_TERMS.test(parsed.data.scenario_prompt)
      ) {
        return parsed.data.scenario_prompt.trim();
      }
    }
  } catch {
    // fallback cleanly
  }

  return fallback;
}

/**
 * Builds a persistent Before / During / After coping card reusing Mindora's core recommender & Playbook.
 * Respects Playbook exclusions (excluded_types, excluded_activity_ids, discomfort) strictly BEFORE any AI wording polish.
 */
export async function generateEventCopingCard(params: {
  event: PrepareEvent;
  userId: string;
  availableMinutes?: number;
}): Promise<CopingCard> {
  const { event, userId, availableMinutes } = params;
  const discreetOnly = isDiscreetPublicEventType(event.event_type);
  const mood: Mood = 'Anxious';
  const contextNote = `${mapEventTypeToTheme(event.event_type)}: ${event.main_concern}. ${event.preparation_goal}`;

  const rec = await recommend(mood, contextNote, userId, {
    discreetOnly,
    ...(typeof availableMinutes === 'number' && availableMinutes > 0
      ? { maxMinutes: availableMinutes }
      : {}),
  });

  const pickedItem = rec.plan?.now || rec.plan?.next?.[0] || null;
  const beforeActivity = pickedItem?.activity || null;
  const beforeReason =
    pickedItem?.reason ||
    (beforeActivity
      ? `Selected to fit ${discreetOnly ? 'discreet preparation' : 'calm centering'} with your preferences.`
      : 'All matching exercises were filtered out by your active exclusions—pause briefly with quiet breathing or rest if comfortable.');

  const defaultDuringReminder =
    event.event_type === 'viva' || event.event_type === 'interview'
      ? 'It is okay to take one calm breath and say, "Let me take a second to organize that point cleanly."'
      : event.event_type === 'difficult_conversation' || event.event_type === 'workplace_discussion'
      ? 'Keep your pace unhurried, stick to one concrete point at a time, and remember you can pause or follow up later.'
      : 'Let your shoulders drop, speak at 80% of your usual speed, and anchor gently on your preparation goal.';

  const defaultAfterFollowup =
    'After it wraps up, take 2 quiet minutes away from screens and optionally note what felt helpful in your Coping Playbook.';

  const baseCard: CopingCard = {
    before_activity_id: beforeActivity?.id ?? null,
    before_activity_title: beforeActivity?.title ?? null,
    before_reason: beforeReason,
    before_duration_minutes:
      pickedItem?.customization?.duration_minutes ?? beforeActivity?.duration_minutes ?? null,
    during_reminder: defaultDuringReminder,
    after_followup: defaultAfterFollowup,
    by: 'rules',
  };

  // Optional AI personalization of During/After reminders ONLY (never changes or overrides eligible activity!)
  const isDemoMode = process.env.DEMO_MODE === 'true';
  const apiKey = process.env.GEMINI_API_KEY;
  if (isDemoMode || !apiKey || apiKey.trim() === '') {
    return baseCard;
  }

  try {
    const aiRes = await executeGeminiJsonCall({
      contents: JSON.stringify({
        event_title: sanitizeForExternalAi(event.title),
        event_type: event.event_type,
        goal: sanitizeForExternalAi(event.preparation_goal),
        before_activity: beforeActivity?.title || 'short quiet pause',
      }),
      systemInstruction: `Write a short 1-sentence "during_reminder" and 1-sentence "after_followup" for an upcoming event coping card. Compassionate, practical, non-clinical. Return JSON ONLY: {"during_reminder":"","after_followup":""}`,
      model: resolveModelName(process.env.GEMINI_MODEL),
      timeoutMs: 4500,
      temperature: 0.4,
      maxOutputTokens: 256,
    });

    if (aiRes.success) {
      const parsed = aiCopingWordingSchema.safeParse(aiRes.data);
      if (parsed.success) {
        const textCheck = `${parsed.data.during_reminder} ${parsed.data.after_followup}`;
        if (!checkSafety(textCheck).triggered && !FORBIDDEN_REHEARSAL_OUTPUT_TERMS.test(textCheck)) {
          return {
            ...baseCard,
            during_reminder: parsed.data.during_reminder.trim(),
            after_followup: parsed.data.after_followup.trim(),
            by: 'ai',
          };
        }
      }
    }
  } catch {
    // Return deterministic baseCard cleanly
  }

  return baseCard;
}
