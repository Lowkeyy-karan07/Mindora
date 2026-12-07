'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { HumanSupportCard } from './HumanSupportCard';
import { MindoraLeafMark, WavyLeafDivider, FernSprig, AcornMark } from './BotanicalMarks';
import {
  ChatMessage,
  ChatResponse,
  Need,
  PlanNextItem,
  PlanNowItem,
  PriorityOverrideValue,
  Recommendation,
  Situation,
  Understanding,
  WellbeingPlan,
} from '@/types';

interface RecommendationsViewProps {
  checkinId: string;
  plan?: WellbeingPlan;
  recommendations: Recommendation[];
  acknowledgement?: string;
  next_step?: string;
  need?: Need;
  understanding?: Understanding;
  situation?: Situation;
  situation_by?: 'ai' | 'rules';
  constraintsRelaxed?: boolean;
  hasNote?: boolean;
  initialNowDone?: boolean;
  onCancel: () => void;
  onSafetyTrigger?: () => void;
}

const QUICK_CHIPS = [
  'Shorter please',
  'No breathing exercises',
  'Something different',
  'Why these?',
];

const ACTIVE_PLAN_STORAGE_KEY = 'mindora_active_plan';

export function RecommendationsView({
  checkinId,
  plan,
  recommendations,
  acknowledgement,
  next_step,
  need,
  understanding,
  situation,
  situation_by = 'rules',
  constraintsRelaxed = false,
  hasNote = false,
  initialNowDone = false,
  onCancel,
  onSafetyTrigger,
}: RecommendationsViewProps) {
  const router = useRouter();
  const [startingActivityId, setStartingActivityId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fallbackNow: PlanNowItem | undefined =
    plan?.now ||
    (recommendations[0]
      ? {
          activity: recommendations[0].activity,
          reason: recommendations[0].reason,
          instruction: recommendations[0].activity.description,
          by: recommendations[0].personalised_by,
        }
      : undefined);

  const fallbackNext: PlanNextItem[] =
    plan?.next ||
    recommendations.slice(1, 3).map((r) => ({
      activity: r.activity,
      reason: r.reason,
      by: r.personalised_by,
    }));

  const [activePlan, setActivePlan] = useState<WellbeingPlan | undefined>(plan);
  const [currentNow, setCurrentNow] = useState<PlanNowItem | undefined>(fallbackNow);
  const [currentNext, setCurrentNext] = useState<PlanNextItem[]>(fallbackNext);
  const [priorityOverrides, setPriorityOverrides] = useState<Record<string, PriorityOverrideValue>>({});
  const [showPriorityDetails, setShowPriorityDetails] = useState<boolean>(false);
  const [isUpdatingPriority, setIsUpdatingPriority] = useState<boolean>(false);
  const [isRelaxed, setIsRelaxed] = useState<boolean>(constraintsRelaxed);
  const [nowDone, setNowDone] = useState<boolean>(initialNowDone);
  const [highlightCards, setHighlightCards] = useState<boolean>(false);

  // Later today interactive accordion & completion state
  const [expandedStepIdx, setExpandedStepIdx] = useState<number | null>(0);
  const [doneSteps, setDoneSteps] = useState<boolean[]>([false, false, false]);

  // Follow-up chat state (ephemeral, client state only)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [isChatLoading, setIsChatLoading] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    setNowDone(initialNowDone);
  }, [initialNowDone]);

  const persistActivePlan = (
    nextNowDone: boolean,
    updatedNow?: PlanNowItem,
    updatedNext?: PlanNextItem[],
    relaxedFlag?: boolean,
    nextFullPlan?: WellbeingPlan
  ) => {
    try {
      const basePlan = nextFullPlan || activePlan || plan;
      const resolvedNow = updatedNow || currentNow || basePlan?.now;
      const updatedPlan: WellbeingPlan | undefined = basePlan
        ? {
            ...basePlan,
            now: resolvedNow || basePlan.now,
            next: updatedNext || currentNext || basePlan.next,
          }
        : undefined;

      sessionStorage.setItem(
        ACTIVE_PLAN_STORAGE_KEY,
        JSON.stringify({
          checkinId,
          plan: updatedPlan,
          recommendations: updatedPlan
            ? [
                ...(updatedPlan.now
                  ? [
                      {
                        activity: updatedPlan.now.activity,
                        reason: updatedPlan.now.reason,
                        personalised_by: updatedPlan.now.by,
                      },
                    ]
                  : []),
                ...updatedPlan.next.map((n) => ({
                  activity: n.activity,
                  reason: n.reason,
                  personalised_by: n.by,
                })),
              ]
            : recommendations,
          acknowledgement: updatedPlan?.acknowledgement || acknowledgement,
          next_step: updatedPlan?.later?.next_step || next_step,
          need: need || updatedPlan?.understanding?.need || understanding?.need,
          understanding: updatedPlan?.understanding || understanding,
          situation: updatedPlan?.situation || situation,
          situation_by: updatedPlan?.situation_by || situation_by,
          constraintsRelaxed: relaxedFlag ?? isRelaxed,
          hasNote,
          nowDone: nextNowDone,
        })
      );
    } catch {
      // Ignore storage errors
    }
  };

  const handleStart = async (activityId: string, stage: 'now' | 'next') => {
    try {
      setStartingActivityId(activityId);
      setError(null);
      persistActivePlan(nowDone);

      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkinId,
          activityId,
        }),
      });

      if (!res.ok) {
        throw new Error('Failed to start session');
      }

      const data = await res.json();
      const sessionId = data.session?.id;

      if (sessionId) {
        const chosenItem =
          stage === 'now'
            ? currentNow
            : currentNext.find((n) => n.activity.id === activityId);
        const customQuery = chosenItem?.customization
          ? `&custom=${encodeURIComponent(JSON.stringify(chosenItem.customization))}`
          : '';
        router.push(`/activity/${sessionId}?stage=${stage}${customQuery}`);
      } else {
        throw new Error('Missing session identifier');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start activity');
      setStartingActivityId(null);
    }
  };

  const handleOverridePriority = async (
    concernId: string,
    override: 'high' | 'medium' | 'low'
  ) => {
    const nextOverrides = { ...priorityOverrides, [concernId]: override };
    setPriorityOverrides(nextOverrides);
    setIsUpdatingPriority(true);
    setError(null);
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkinId,
          message: `Adjust priority for ${concernId}`,
          replan_concerns: true,
          priority_overrides: nextOverrides,
        }),
      });
      if (!res.ok) throw new Error('Could not update priority order');
      const data = await res.json();
      if (data.plan) {
        setActivePlan(data.plan);
        setCurrentNow(data.plan.now);
        setCurrentNext(data.plan.next || []);
        persistActivePlan(nowDone, data.plan.now, data.plan.next || [], Boolean(data.constraints_relaxed), data.plan);
        setHighlightCards(true);
        setTimeout(() => setHighlightCards(false), 900);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not recalculate plan');
    } finally {
      setIsUpdatingPriority(false);
    }
  };

  const handleSendMessage = async (msgToSend?: string) => {
    const text = (msgToSend !== undefined ? msgToSend : inputText).trim();
    if (!text || isChatLoading || chatMessages.length >= 6) return;

    const userMsg: ChatMessage = { role: 'user', content: text };
    const updatedHistory = [...chatMessages, userMsg];
    setChatMessages(updatedHistory);
    setInputText('');
    setChatError(null);
    setIsChatLoading(true);

    try {
      const currentActivityIds = [
        ...(currentNow ? [currentNow.activity.id] : []),
        ...currentNext.map((n) => n.activity.id),
      ];
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          checkinId,
          message: text,
          history: chatMessages.slice(-6),
          current_activity_ids: currentActivityIds,
        }),
      });

      if (!res.ok) {
        throw new Error('Could not adjust plan right now.');
      }

      const data: ChatResponse = await res.json();

      if (data.safety) {
        if (onSafetyTrigger) {
          onSafetyTrigger();
        }
        return;
      }

      let updatedNowState = currentNow;
      let updatedNextState = currentNext;

      if (data.now) {
        updatedNowState = data.now;
        setCurrentNow(data.now);
      } else if (Array.isArray(data.recommendations) && data.recommendations.length === 0) {
        updatedNowState = undefined;
        setCurrentNow(undefined);
      } else if (data.recommendations && data.recommendations.length > 0) {
        updatedNowState = {
          activity: data.recommendations[0].activity,
          reason: data.recommendations[0].reason,
          instruction: currentNow?.instruction || data.recommendations[0].activity.description,
          by: data.recommendations[0].personalised_by,
        };
        setCurrentNow(updatedNowState);
      }

      if (Array.isArray(data.next)) {
        updatedNextState = data.next;
        setCurrentNext(data.next);
      } else if (data.recommendations && data.recommendations.length > 1) {
        updatedNextState = data.recommendations.slice(1, 3).map((r) => ({
          activity: r.activity,
          reason: r.reason,
          by: r.personalised_by,
        }));
        setCurrentNext(updatedNextState);
      } else if (Array.isArray(data.recommendations) && data.recommendations.length <= 1) {
        updatedNextState = [];
        setCurrentNext([]);
      }

      const nextRelaxed = Boolean(data.constraints_relaxed || data.relaxation_note);
      setIsRelaxed(nextRelaxed);
      persistActivePlan(nowDone, updatedNowState, updatedNextState, nextRelaxed);

      setHighlightCards(true);
      setTimeout(() => setHighlightCards(false), 1200);

      if (data.reply) {
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          content: data.reply,
          personalised_by: data.personalised_by,
        };
        setChatMessages((prev) => [...prev, assistantMsg]);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setIsChatLoading(false);
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'breathing':
        return {
          label: 'Breathing',
          color: 'text-[#8eb0c9] border-[#6f8aa0]/45',
        };
      case 'grounding':
        return {
          label: 'Grounding',
          color: 'text-[#8aa66b] border-[#8aa66b]/45',
        };
      case 'journaling':
        return {
          label: 'Journaling',
          color: 'text-[#c9a227] border-[#c9a227]/45',
        };
      case 'break':
        return {
          label: 'Quick Break',
          color: 'text-[#d98457] border-[#b5653a]/45',
        };
      default:
        return {
          label: type,
          color: 'text-[#efe8d6] border-[rgba(239,232,214,0.28)]',
        };
    }
  };

  const effectivePlan = activePlan || plan;
  const effectiveAck = effectivePlan?.acknowledgement || acknowledgement;
  const ackSource = effectivePlan?.acknowledgement_by || currentNow?.by || 'rules';
  const effectiveUnderstanding = effectivePlan?.understanding || understanding;
  const effectiveNeed = need || effectiveUnderstanding?.need;
  const effectiveWhyOrder = effectivePlan?.why_this_order;
  const whyOrderSource = effectivePlan?.why_this_order_by || ackSource;
  const effectiveSituation = effectivePlan?.situation || situation;
  const sitSource = effectivePlan?.situation_by || situation_by || 'rules';
  const effectiveActionSteps = effectivePlan?.later?.action_steps || effectiveSituation?.action_steps || [];
  const effectiveNextStep = effectivePlan?.later?.next_step || next_step;
  const laterSource = effectivePlan?.later?.by || sitSource;
  const activeConcerns = effectiveUnderstanding?.concerns || [];
  const resolvedConcerns = effectiveUnderstanding?.resolved_concerns || [];
  const deferredConcerns = effectivePlan?.deferred_concerns || [];
  const isNoteInterpreted = Boolean(
    hasNote && (effectivePlan?.note_interpreted ?? (ackSource === 'ai' || sitSource === 'ai'))
  );

  // "Later today" plain count
  const doneCount = effectiveActionSteps.filter((_, i) => Boolean(doneSteps[i])).length;
  const laterTotal = effectiveActionSteps.length || 3;

  return (
    <div className="space-y-6 mindora-page-enter">
      <div className="text-left space-y-1">
        <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#efe8d6]">
          Your personal wellbeing plan
        </h2>
        {hasNote && isNoteInterpreted && (
          <p className="text-[#b9bfa9] text-sm font-medium">
            Based on what you wrote and how you feel
          </p>
        )}
        {hasNote && !isNoteInterpreted && (
          <p className="text-[#b9bfa9] text-sm font-medium">
            Turn on AI mode to get suggestions based on your note.
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-[6px] bg-[#964f29]/30 border border-[#b5653a] text-[#efe8d6] text-sm"
        >
          {error}
        </div>
      )}

      {/* 1. Acknowledgement, "Looks like you need: X", and why_this_order */}
      {effectiveAck && (
        <section aria-label="Reflection" className="forest-glass p-5 sm:p-6 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#8aa66b] text-sm font-bold">
              <FernSprig className="w-5 h-5" />
              <span>A gentle reflection for you</span>
            </div>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                ackSource === 'ai'
                  ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                  : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
              }`}
            >
              {ackSource === 'ai' ? 'AI' : 'Rules'}
            </span>
          </div>

          <p className="text-base leading-relaxed text-[#efe8d6]">{effectiveAck}</p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {effectiveNeed && (
              <span
                data-testid="need-tag"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#efe8d6] border-b border-[#c9a227] pb-0.5"
              >
                <AcornMark className="w-3.5 h-3.5 text-[#c9a227]" />
                <span>
                  Looks like you need: <strong className="capitalize text-[#efe8d6]">{effectiveNeed}</strong>
                </span>
              </span>
            )}
          </div>

          {effectiveWhyOrder && (
            <div className="pt-3 border-t border-[rgba(239,232,214,0.14)] flex items-start justify-between gap-2 text-xs text-[#b9bfa9] leading-relaxed">
              <p>
                <strong className="text-[#efe8d6]">Why this order:</strong> {effectiveWhyOrder}
              </p>
              <span
                className={`shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  whyOrderSource === 'ai'
                    ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                    : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
                }`}
              >
                {whyOrderSource === 'ai' ? 'AI' : 'Rules'}
              </span>
            </div>
          )}

          {(activeConcerns.length > 0 || resolvedConcerns.length > 0) && (
            <div className="pt-3 border-t border-[rgba(239,232,214,0.14)] space-y-2.5" data-testid="concerns-priority-summary">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#8aa66b]">
                  Recognized concerns: {activeConcerns.map((c) => c.title).join(', ') || 'None active'}
                </span>
                <div className="flex items-center gap-2">
                  {isUpdatingPriority && (
                    <span className="text-[#b9bfa9] italic">Updating plan...</span>
                  )}
                  <button
                    type="button"
                    aria-expanded={showPriorityDetails}
                    onClick={() => setShowPriorityDetails((v) => !v)}
                    className="earthy-btn-secondary px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    {showPriorityDetails ? 'Hide priorities' : 'Show priorities & adjust'}
                  </button>
                </div>
              </div>

              {showPriorityDetails && (
                <div className="space-y-2" data-testid="concerns-priority-list">
                  {activeConcerns.map((concern) => {
                    const score = concern.priority?.effective_score;
                    const currentOverride = priorityOverrides[concern.id] ?? concern.priority?.user_override;
                    return (
                      <div
                        key={concern.id}
                        className="rounded-[6px] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] p-3 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#efe8d6]">{concern.title}</span>
                            <span className="text-[11px] text-[#b9bfa9] underline capitalize">
                              {concern.theme.replace('_', ' ')}
                            </span>
                            {score !== undefined && (
                              <span className="px-2 py-0.5 rounded-[4px] bg-[#5a4632] text-[#efe8d6] text-[10px] font-bold">
                                Priority {Math.round(score)}
                                {concern.priority?.is_provisional ? ' (provisional)' : ''}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1" role="group" aria-label={`Priority override for ${concern.title}`}>
                            {(['high', 'medium', 'low'] as const).map((level) => (
                              <button
                                key={level}
                                type="button"
                                disabled={isUpdatingPriority}
                                onClick={() => handleOverridePriority(concern.id, level)}
                                className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-bold uppercase transition-colors ${
                                  currentOverride === level
                                    ? 'bg-[#964f29] text-[#efe8d6] border-[#6e371a]'
                                    : 'bg-[#2a3a2f] text-[#b9bfa9] border-[rgba(239,232,214,0.2)] hover:text-[#efe8d6]'
                                }`}
                              >
                                {level === 'medium' ? 'Med' : level}
                              </button>
                            ))}
                          </div>
                        </div>

                        {concern.uncertainty && (
                          <p className="text-[11px] text-[#b9bfa9]">{concern.uncertainty}</p>
                        )}
                      </div>
                    );
                  })}

                  {resolvedConcerns.length > 0 && (
                    <p className="text-[11px] text-[#b9bfa9] pt-0.5">
                      Historical / resolved (not prioritized):{' '}
                      {resolvedConcerns.map((c) => c.title).join(', ')}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 2. "Your situation" card */}
      {effectiveSituation && (
        <section
          aria-label="Your situation"
          className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.22)] rounded-[8px] p-5 sm:p-6 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[#efe8d6] font-semibold text-lg">
              Your situation
            </h3>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                sitSource === 'ai'
                  ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                  : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
              }`}
            >
              {sitSource === 'ai' ? 'AI-written' : 'Template'}
            </span>
          </div>

          <p className="text-base text-[#efe8d6] leading-relaxed">
            {effectiveSituation.summary}
          </p>

          {effectiveSituation.what_is_in_your_control && (
            <div className="bg-[#1f2a22] border-l-[3px] border-l-[#c9a227] border border-[rgba(239,232,214,0.14)] rounded-r-[6px] p-3.5 text-sm text-[#efe8d6]">
              <strong className="font-bold text-[#c9a227] block mb-0.5">
                What&apos;s in your control:
              </strong>
              <span className="leading-relaxed">
                {effectiveSituation.what_is_in_your_control}
              </span>
            </div>
          )}
        </section>
      )}

      <WavyLeafDivider />

      {isRelaxed && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-[6px] bg-[#5a4632]/40 border border-[#c9a227]/45 text-xs text-[#efe8d6] text-left"
        >
          Your active exclusions and time limits remain strictly enforced.
        </div>
      )}

      {!currentNow && currentNext.length === 0 && (
        <div
          role="status"
          className="forest-glass p-5 text-left space-y-2 border-[#b5653a]/60"
        >
          <p className="text-sm font-bold text-[#efe8d6]">
            No practices match all of your active filters together
          </p>
          <p className="text-xs text-[#b9bfa9]">
            Mindora kept your exclusions and time limit intact. Try asking below for slightly more time or a different category.
          </p>
        </div>
      )}

      {/* 3. "Right now": Warm Cream Paper Card with Bark-Brown Top Border */}
      {currentNow && (
        <section aria-label="Right now" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg sm:text-xl font-semibold text-[#efe8d6]">
              Right now (about 1–2 minutes)
            </h3>
            <div className="flex items-center gap-2">
              {nowDone && (
                <span
                  data-testid="now-done-badge"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#6b8f4e] text-[#efe8d6]"
                >
                  ✓ Done
                </span>
              )}
              <span
                className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  currentNow.by === 'ai'
                    ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                    : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
                }`}
              >
                {currentNow.by === 'ai' ? 'AI' : 'Rules'}
              </span>
            </div>
          </div>

          {(() => {
            const typeBadge = getTypeBadge(currentNow.activity.type);
            const isStarting = startingActivityId === currentNow.activity.id;

            return (
              <div
                data-testid="now-card"
                className={`earthy-paper-card p-5 sm:p-6 space-y-4 ${
                  nowDone ? 'border-t-[#6b8f4e]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 flex-wrap text-xs">
                    <span className="font-bold uppercase tracking-wide text-[#5a4632] border-b border-[#5a4632]/50 pb-0.5">
                      {typeBadge.label}
                    </span>
                    <span className="font-semibold text-[#5a4632]">
                      {currentNow.customization?.duration_minutes ?? currentNow.activity.duration_minutes} min · Quick relief
                    </span>
                    {currentNow.target_concern_titles && currentNow.target_concern_titles.length > 0 && (
                      <span className="font-medium text-[#2b2a22] bg-[#e5dbc2] px-2 py-0.5 rounded-[4px] border border-[#5a4632]/25">
                        For: {currentNow.target_concern_titles[0]}
                      </span>
                    )}
                  </div>

                  <MindoraLeafMark className="w-6 h-6 text-[#6b8f4e] shrink-0" />
                </div>

                <div>
                  <h4 className="font-display text-xl sm:text-2xl font-bold text-[#2b2a22] mb-2">
                    {currentNow.activity.title}
                  </h4>
                  <div className="bg-[#e8dec7] border border-[#5a4632]/25 rounded-[6px] p-4 text-sm sm:text-base text-[#2b2a22] font-medium leading-relaxed mb-3">
                    {currentNow.instruction}
                  </div>
                  <div className="text-sm text-[#5a4632] leading-relaxed">
                    <strong className="text-[#2b2a22]">Why this:</strong> {currentNow.reason}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(startingActivityId)}
                  onClick={() => handleStart(currentNow.activity.id, 'now')}
                  className="w-full py-3.5 px-6 earthy-btn-primary disabled:opacity-50 font-bold text-base cursor-pointer"
                >
                  {isStarting
                    ? 'Starting...'
                    : nowDone
                    ? 'Completed ✓ — Practice again →'
                    : 'Start now →'}
                </button>
              </div>
            );
          })()}
        </section>
      )}

      {/* 4. "Next, when you're ready": Slightly overlapping index-card tiles */}
      {currentNext.length > 0 && (
        <section
          aria-label="Next, when you're ready"
          data-testid="next-section"
          data-highlighted={nowDone ? 'true' : 'false'}
          className={`space-y-3 rounded-[8px] transition-colors ${
            nowDone
              ? 'bg-[#2a3a2f] p-4 sm:p-5 border-2 border-[#b5653a]'
              : 'bg-transparent p-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg sm:text-xl font-semibold text-[#efe8d6]">
              Next, when you&apos;re ready
            </h3>
            <div className="flex items-center gap-2">
              <span className="sm:hidden text-xs text-[#b9bfa9]">
                Swipe cards →
              </span>
              {nowDone && (
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-[4px] bg-[#964f29] text-[#efe8d6]">
                  Up next
                </span>
              )}
            </div>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2 -mx-4 px-4 no-scrollbar sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible">
            {currentNext.map((item, idx) => {
              const { activity, reason, by } = item;
              const typeBadge = getTypeBadge(activity.type);
              const isStarting = startingActivityId === activity.id;

              return (
                <div
                  key={activity.id}
                  data-testid="next-card"
                  className={`min-w-[85%] sm:min-w-0 snap-center shrink-0 earthy-index-tile p-5 flex flex-col justify-between ${
                    idx === 1 ? 'sm:mt-2 sm:-ml-2' : ''
                  } ${
                    highlightCards ? 'border-[#c9a227]' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2.5 flex-wrap text-xs">
                        <span className={`font-bold border-b pb-0.5 ${typeBadge.color}`}>
                          {typeBadge.label}
                        </span>
                        <span className="text-[#b9bfa9]">
                          {item.customization?.duration_minutes ?? activity.duration_minutes} min
                        </span>
                        {item.target_concern_titles && item.target_concern_titles.length > 0 && (
                          <span className="text-[11px] text-[#efe8d6] bg-[#1f2a22] px-2 py-0.5 rounded-[4px] border border-[rgba(239,232,214,0.14)]">
                            For: {item.target_concern_titles[0]}
                          </span>
                        )}
                      </div>

                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          by === 'ai'
                            ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                            : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
                        }`}
                      >
                        {by === 'ai' ? 'AI' : 'Rules'}
                      </span>
                    </div>

                    <h4 className="font-display text-lg font-bold text-[#efe8d6] mb-1.5">
                      {activity.title}
                    </h4>
                    <p className="text-[#b9bfa9] text-sm leading-relaxed mb-3">
                      {activity.description}
                    </p>

                    <div className="bg-[#1f2a22] border-l-2 border-l-[#8aa66b] rounded-r-[4px] p-3 text-xs sm:text-sm text-[#efe8d6] mb-4">
                      <strong className="text-[#8aa66b]">Why this:</strong> {reason}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(startingActivityId)}
                    onClick={() => handleStart(activity.id, 'next')}
                    className="w-full px-4 py-2.5 earthy-btn-secondary font-bold text-sm cursor-pointer disabled:opacity-50"
                  >
                    {isStarting ? 'Starting...' : 'Start Activity →'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <WavyLeafDivider />

      {/* 5. "Later today": Checklist on Lined Cream Paper */}
      {(effectiveActionSteps.length > 0 || effectiveNextStep) && (
        <section aria-label="Later today" className="space-y-4">
          <div className="earthy-lined-paper p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap border-b border-[#5a4632]/25 pb-3">
              <h3 className="text-lg sm:text-xl font-bold text-[#2b2a22]">
                Later today
              </h3>

              <div className="flex items-center gap-3">
                {effectiveActionSteps.length > 0 && (
                  <span className="text-xs font-bold text-[#5a4632] tabular-nums">
                    {doneCount} of {laterTotal} done
                  </span>
                )}

                <span
                  className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    laterSource === 'ai'
                      ? 'bg-[#6b8f4e] text-[#efe8d6] border-[#5a4632]/30'
                      : 'bg-[#e3d7bc] text-[#2b2a22] border-[#5a4632]/35'
                  }`}
                >
                  {laterSource === 'ai' ? 'AI-written' : 'Template'}
                </span>
              </div>
            </div>

            {effectiveActionSteps.length > 0 && (
              <div className="space-y-2.5">
                {effectiveActionSteps.map((step, idx) => {
                  const isExpanded = expandedStepIdx === idx;
                  const isStepDone = Boolean(doneSteps[idx]);
                  const timeChip =
                    step.time === 'now'
                      ? { label: 'Now', color: 'bg-[#964f29] text-[#efe8d6] border-[#6e371a]' }
                      : step.time === 'today'
                      ? { label: 'Today', color: 'bg-[#6b8f4e] text-[#efe8d6] border-[#4e6a37]' }
                      : {
                          label: 'This week',
                          color: 'bg-[#5a4632] text-[#efe8d6] border-[#3d2e20]',
                        };

                  return (
                    <div
                      key={idx}
                      data-testid="later-step-card"
                      className={`rounded-[6px] border transition-colors ${
                        isStepDone
                          ? 'bg-[#e3dec9] border-[#6b8f4e]'
                          : 'bg-[#f1ead8]/90 border-[#5a4632]/28'
                      }`}
                    >
                      <div className="flex items-center gap-3 p-3.5 sm:p-4">
                        <button
                          type="button"
                          aria-label={`Mark "${step.step}" done`}
                          aria-pressed={isStepDone}
                          onClick={() =>
                            setDoneSteps((prev) =>
                              prev.map((val, i) => (i === idx ? !val : val))
                            )
                          }
                          className={`w-6 h-6 rounded-[4px] border-[1.5px] flex items-center justify-center shrink-0 text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${
                            isStepDone
                              ? 'bg-[#6b8f4e] border-[#4e6a37] text-[#efe8d6]'
                              : 'bg-[#f1ead8] border-[#5a4632]/60 text-transparent hover:border-[#964f29]'
                          }`}
                        >
                          ✓
                        </button>

                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedStepIdx((prev) => (prev === idx ? null : idx))
                          }
                          className="flex-1 flex items-center justify-between gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-[4px] px-1 py-0.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${timeChip.color}`}
                            >
                              {timeChip.label}
                            </span>
                            <h4
                              className={`font-bold text-sm leading-snug ${
                                isStepDone ? 'line-through text-[#5a4632]' : 'text-[#2b2a22]'
                              }`}
                            >
                              {step.step}
                            </h4>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`text-xs text-[#5a4632] transition-transform duration-200 motion-reduce:transition-none ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          >
                            ▾
                          </span>
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-4 pl-13 text-sm text-[#5a4632] leading-relaxed">
                          {step.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-xs text-[#5a4632] text-left pt-2 border-t border-[#5a4632]/20">
              These are everyday coping ideas, not medical, legal or professional advice.
            </p>

            {deferredConcerns.length > 0 && (
              <div className="rounded-[6px] bg-[#e5dbc2] border border-[#5a4632]/30 p-3.5 text-xs space-y-1 text-[#2b2a22]">
                <p className="font-bold text-[#5a4632]">
                  Nighttime deferral option (your choice)
                </p>
                {deferredConcerns.map((d) => (
                  <p key={d.concern_id}>
                    <strong>{d.title}:</strong> {d.reason}
                  </p>
                ))}
              </div>
            )}
          </div>

          {effectiveNextStep && (
            <section
              aria-label="One small step for today"
              className="bg-[#26352b] border-[1.5px] border-[#8aa66b]/50 rounded-[8px] p-5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#8aa66b] text-sm font-bold">
                  <AcornMark className="w-4 h-4" />
                  <span>One small step for today</span>
                </div>
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    laterSource === 'ai'
                      ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                      : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
                  }`}
                >
                  {laterSource === 'ai' ? 'AI' : 'Rules'}
                </span>
              </div>
              <p className="text-base leading-relaxed text-[#efe8d6]">{effectiveNextStep}</p>
            </section>
          )}
        </section>
      )}

      {/* 6. Follow-up Chat Panel */}
      <section aria-label="Adjust recommendations chat" className="forest-glass p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-lg font-semibold text-[#efe8d6]">
              Want to adjust these?
            </h3>
            <p className="text-xs text-[#b9bfa9]">
              Refine Right now and Next activities with quick requests or short notes.
            </p>
          </div>
          <span
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-[4px] border shrink-0 ${
              chatMessages.length >= 6
                ? 'bg-[#964f29] text-[#efe8d6] border-[#6e371a]'
                : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.22)]'
            }`}
          >
            {chatMessages.length}/6 messages
          </span>
        </div>

        {/* Flat Quick-reply Chips */}
        <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Quick adjustment chips">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isChatLoading || chatMessages.length >= 6}
              onClick={() => handleSendMessage(chip)}
              className="text-xs font-semibold px-3 py-1.5 rounded-[5px] bg-[#1f2a22] hover:bg-[#314337] border border-[rgba(239,232,214,0.26)] text-[#efe8d6] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] disabled:opacity-40 cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Conversation Message List (Cream bubbles) */}
        {chatMessages.length > 0 && (
          <div
            aria-live="polite"
            className="space-y-3 pt-3 border-t border-[rgba(239,232,214,0.14)] max-h-72 overflow-y-auto"
          >
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-[8px] p-3.5 text-sm leading-relaxed border ${
                    msg.role === 'user'
                      ? 'bg-[#f1ead8] text-[#2b2a22] border-[#5a4632]/40 font-medium'
                      : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.22)]'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-bold text-[#8aa66b] uppercase tracking-wider">
                        Mindora Coach
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          msg.personalised_by === 'ai'
                            ? 'bg-[#6b8f4e]/25 text-[#efe8d6] border-[#8aa66b]/55'
                            : 'bg-[#2a3a2f] text-[#efe8d6] border-[rgba(239,232,214,0.28)]'
                        }`}
                      >
                        {msg.personalised_by === 'ai' ? 'AI' : 'Rules'}
                      </span>
                    </div>
                  )}
                  <p>{msg.content}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {isChatLoading && (
          <div aria-live="polite" className="text-xs text-[#8aa66b] italic py-1">
            Adjusting your suggestions...
          </div>
        )}

        {chatError && (
          <div className="p-3 rounded-[6px] bg-[#964f29]/30 border border-[#b5653a] text-[#efe8d6] text-xs">
            {chatError}
          </div>
        )}

        {chatMessages.length >= 6 ? (
          <p className="text-xs text-[#efe8d6] bg-[#5a4632]/40 p-3 rounded-[6px] border border-[#c9a227]/45 text-left">
            You have reached the 6-message adjustment limit. Please choose an activity above to begin your practice.
          </p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            autoComplete="off"
            className="space-y-2 pt-1"
          >
            <div className="flex gap-2 items-center">
              <label htmlFor="chat-message-input" className="sr-only">
                Adjust your suggestions
              </label>
              <input
                id="chat-message-input"
                name="chat-message"
                type="text"
                autoComplete="off"
                data-lpignore="true"
                maxLength={300}
                disabled={isChatLoading || chatMessages.length >= 6}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Type a request (e.g., 'no breathing', 'short', 'why these?')..."
                className="flex-1 px-3.5 py-2.5 earthy-paper-input text-sm disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isChatLoading || chatMessages.length >= 6}
                className="earthy-btn-primary px-4 py-2.5 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-40"
                aria-label="Send message"
              >
                Send
              </button>
            </div>
            <div className="text-[11px] text-[#b9bfa9] text-right tabular-nums">
              {inputText.length}/300
            </div>
          </form>
        )}

        <p className="text-xs text-[#b9bfa9] text-left pt-2 border-t border-[rgba(239,232,214,0.14)]">
          This chat only adjusts your suggestions. It isn&apos;t therapy or an emergency service.
        </p>
      </section>

      {/* Optional Just Listen & Human Support access inside support experience */}
      <div className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.2)] rounded-[8px] p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#efe8d6]">
          Prefer calm reflective listening without suggestions?
        </span>
        <Link
          href="/thought-clarity?mode=just_listen"
          className="earthy-btn-secondary px-3.5 py-1.5 font-bold"
        >
          Just Listen →
        </Link>
      </div>

      <HumanSupportCard compact />

      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-[#b9bfa9] hover:text-[#efe8d6] underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
        >
          ← Back to check-in
        </button>

        <Link
          href="/dashboard"
          className="text-sm font-bold text-[#efe8d6] hover:text-[#c9a227] underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
        >
          View Dashboard →
        </Link>
      </div>
    </div>
  );
}
