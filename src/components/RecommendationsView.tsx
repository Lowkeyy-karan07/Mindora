'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { HumanSupportCard } from './HumanSupportCard';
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
  const [isHoveringStartNow, setIsHoveringStartNow] = useState<boolean>(false);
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
          color: 'bg-sky-400/15 text-sky-200 border-sky-300/30',
          icon: '🌬️',
        };
      case 'grounding':
        return {
          label: 'Grounding',
          color: 'bg-[#6ee7b7]/15 text-[#6ee7b7] border-[#6ee7b7]/35',
          icon: '🌿',
        };
      case 'journaling':
        return {
          label: 'Journaling',
          color: 'bg-amber-400/15 text-amber-200 border-amber-300/30',
          icon: '📝',
        };
      case 'break':
        return {
          label: 'Quick Break',
          color: 'bg-violet-400/15 text-violet-200 border-violet-300/30',
          icon: '☕',
        };
      default:
        return {
          label: type,
          color: 'bg-white/10 text-[#ecfdf5] border-white/20',
          icon: '✨',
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

  // "Later today" done ring calculations
  const doneCount = effectiveActionSteps.filter((_, i) => Boolean(doneSteps[i])).length;
  const laterTotal = effectiveActionSteps.length || 3;
  const laterRadius = 11;
  const laterCirc = 2 * Math.PI * laterRadius;
  const laterOffset = laterCirc * (1 - doneCount / Math.max(1, laterTotal));

  // "Right now" progress arc calculations
  const nowStarting = Boolean(currentNow && startingActivityId === currentNow.activity.id);
  const nowProgress = nowDone ? 1 : nowStarting ? 0.92 : isHoveringStartNow ? 0.65 : 0.22;
  const arcRadius = 16;
  const arcHalfCirc = Math.PI * arcRadius;
  const arcDashOffset = arcHalfCirc * (1 - nowProgress);

  return (
    <div className="space-y-6 mindora-page-enter">
      <div className="text-center space-y-1.5">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ecfdf5]">
          Your personal wellbeing plan
        </h2>
        {hasNote && isNoteInterpreted && (
          <p className="text-[#a7c4b8] text-xs sm:text-sm font-medium">
            Based on what you wrote and how you feel
          </p>
        )}
        {hasNote && !isNoteInterpreted && (
          <p className="text-[#a7c4b8] text-xs sm:text-sm font-medium">
            Turn on AI mode to get suggestions based on your note.
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-300/40 text-rose-100 text-sm text-center"
        >
          {error}
        </div>
      )}

      {/* 1. Acknowledgement, "Looks like you need: X", and why_this_order */}
      {effectiveAck && (
        <section aria-label="Reflection" className="forest-glass p-5 sm:p-6 shadow-lg space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#6ee7b7] text-sm font-bold">
              <span aria-hidden="true">🌱</span>
              <span>A gentle reflection for you</span>
            </div>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                ackSource === 'ai'
                  ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                  : 'bg-white/10 text-[#ecfdf5] border-white/20'
              }`}
            >
              {ackSource === 'ai' ? 'AI' : 'Rules'}
            </span>
          </div>

          <p className="text-sm sm:text-base leading-relaxed text-[#ecfdf5]">{effectiveAck}</p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {effectiveNeed && (
              <span
                data-testid="need-tag"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#6ee7b7]/15 text-[#6ee7b7] border border-[#6ee7b7]/35"
              >
                <span aria-hidden="true">🎯</span>
                <span>
                  Looks like you need: <strong className="capitalize text-[#ecfdf5]">{effectiveNeed}</strong>
                </span>
              </span>
            )}
          </div>

          {effectiveWhyOrder && (
            <div className="pt-3 border-t border-white/15 flex items-start justify-between gap-2 text-xs text-[#a7c4b8] leading-relaxed">
              <p>
                <strong className="text-[#ecfdf5]">Why this order:</strong> {effectiveWhyOrder}
              </p>
              <span
                className={`shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  whyOrderSource === 'ai'
                    ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                    : 'bg-white/10 text-[#ecfdf5] border-white/20'
                }`}
              >
                {whyOrderSource === 'ai' ? 'AI' : 'Rules'}
              </span>
            </div>
          )}

          {(activeConcerns.length > 0 || resolvedConcerns.length > 0) && (
            <div className="pt-3 border-t border-white/15 space-y-2.5" data-testid="concerns-priority-summary">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#6ee7b7]">
                  Recognized concerns: {activeConcerns.map((c) => c.title).join(', ') || 'None active'}
                </span>
                <div className="flex items-center gap-2">
                  {isUpdatingPriority && (
                    <span className="text-[#a7c4b8] italic">Updating plan...</span>
                  )}
                  <button
                    type="button"
                    aria-expanded={showPriorityDetails}
                    onClick={() => setShowPriorityDetails((v) => !v)}
                    className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[#ecfdf5] font-semibold text-[11px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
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
                        className="rounded-2xl bg-[#071f19]/50 border border-white/10 p-3 text-xs space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#ecfdf5]">{concern.title}</span>
                            <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#a7c4b8] text-[10px] capitalize">
                              {concern.theme.replace('_', ' ')}
                            </span>
                            {score !== undefined && (
                              <span className="px-2 py-0.5 rounded-full bg-[#a3e635]/15 text-[#a3e635] border border-[#a3e635]/30 text-[10px] font-bold">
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
                                className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase transition-colors ${
                                  currentOverride === level
                                    ? 'bg-[#a3e635] text-[#0b2a22] border-[#a3e635]'
                                    : 'bg-white/5 text-[#a7c4b8] border-white/15 hover:text-[#ecfdf5]'
                                }`}
                              >
                                {level === 'medium' ? 'Med' : level}
                              </button>
                            ))}
                          </div>
                        </div>

                        {concern.uncertainty && (
                          <p className="text-[11px] text-[#a7c4b8]">{concern.uncertainty}</p>
                        )}
                      </div>
                    );
                  })}

                  {resolvedConcerns.length > 0 && (
                    <p className="text-[11px] text-[#a7c4b8] pt-0.5">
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

      {/* 2. "Your situation" card (summary, what's in your control) */}
      {effectiveSituation && (
        <section
          aria-label="Your situation"
          className="forest-glass p-5 sm:p-6 shadow-lg space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#ecfdf5] font-extrabold text-base sm:text-lg">
              <span aria-hidden="true">🧭</span>
              <span>Your situation</span>
            </div>
            <span
              className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                sitSource === 'ai'
                  ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                  : 'bg-white/10 text-[#ecfdf5] border-white/20'
              }`}
            >
              {sitSource === 'ai' ? 'AI-written' : 'Template'}
            </span>
          </div>

          <p className="text-sm text-[#ecfdf5] leading-relaxed font-medium">
            {effectiveSituation.summary}
          </p>

          {effectiveSituation.what_is_in_your_control && (
            <div className="bg-[#071f19]/55 border border-[#6ee7b7]/25 rounded-[20px] p-4 text-xs sm:text-sm text-[#d5ede3] flex items-start gap-2.5">
              <span className="text-[#a3e635] text-base leading-none mt-0.5" aria-hidden="true">
                🎯
              </span>
              <div>
                <strong className="font-bold text-[#6ee7b7] block mb-0.5">
                  What&apos;s in your control:
                </strong>
                <span className="text-[#ecfdf5]/95 leading-relaxed">
                  {effectiveSituation.what_is_in_your_control}
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {isRelaxed && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-2xl bg-amber-400/15 border border-amber-300/35 text-xs text-amber-100 text-center"
        >
          Your active exclusions and time limits remain strictly enforced.
        </div>
      )}

      {!currentNow && currentNext.length === 0 && (
        <div
          role="status"
          className="forest-glass p-5 text-center space-y-2 border border-amber-300/35"
        >
          <p className="text-sm font-bold text-[#ecfdf5]">
            No practices match all of your active filters together
          </p>
          <p className="text-xs text-[#a7c4b8]">
            Mindora kept your exclusions and time limit intact. Try asking below for slightly more time or a different category.
          </p>
        </div>
      )}

      {/* 3. "Right now (about 1-2 minutes)" large glass card with progress arc */}
      {currentNow && (
        <section aria-label="Right now" className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-base sm:text-lg font-extrabold text-[#ecfdf5] flex items-center gap-2">
              <span aria-hidden="true">⚡</span>
              <span>Right now (about 1–2 minutes)</span>
            </h3>
            <div className="flex items-center gap-2">
              {nowDone && (
                <span
                  data-testid="now-done-badge"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#a3e635] text-[#0b2a22]"
                >
                  ✓ Done
                </span>
              )}
              <span
                className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  currentNow.by === 'ai'
                    ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                    : 'bg-white/10 text-[#ecfdf5] border-white/20'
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
                className={`forest-glass-strong p-5 sm:p-6 shadow-xl border transition-all duration-200 motion-reduce:transition-none space-y-4 ${
                  nowDone
                    ? 'border-[#a3e635]/70 shadow-[#a3e635]/10'
                    : highlightCards
                    ? 'border-[#6ee7b7] ring-2 ring-[#6ee7b7]/40'
                    : 'border-[#6ee7b7]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${typeBadge.color}`}
                    >
                      <span>{typeBadge.icon}</span>
                      <span>{typeBadge.label}</span>
                    </span>
                    <span className="text-xs font-semibold text-[#6ee7b7] bg-[#071f19]/55 border border-[#6ee7b7]/30 px-2.5 py-0.5 rounded-full">
                      {currentNow.customization?.duration_minutes ?? currentNow.activity.duration_minutes} min • Quick relief
                    </span>
                    {currentNow.target_concern_titles && currentNow.target_concern_titles.length > 0 && (
                      <span className="text-[11px] font-medium text-[#d5ede3] bg-white/[0.08] px-2.5 py-0.5 rounded-full">
                        For: {currentNow.target_concern_titles[0]}
                      </span>
                    )}
                  </div>

                  {/* Progress Arc Gauge */}
                  <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                    <svg className="w-11 h-7" viewBox="0 0 44 26">
                      <path
                        d="M 6 22 A 16 16 0 0 1 38 22"
                        fill="none"
                        stroke="rgba(255,255,255,0.16)"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 6 22 A 16 16 0 0 1 38 22"
                        fill="none"
                        stroke={nowDone ? '#a3e635' : '#6ee7b7'}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={arcHalfCirc}
                        strokeDashoffset={arcDashOffset}
                        className="transition-all duration-300 motion-reduce:transition-none"
                      />
                    </svg>
                  </div>
                </div>

                <div>
                  <h4 className="text-xl sm:text-2xl font-extrabold text-[#ecfdf5] mb-2">
                    {currentNow.activity.title}
                  </h4>
                  <div className="bg-[#071f19]/60 border border-[#6ee7b7]/25 rounded-[20px] p-4 text-sm text-[#ecfdf5] font-medium leading-relaxed mb-3">
                    {currentNow.instruction}
                  </div>
                  <div className="bg-white/[0.05] border border-white/10 rounded-[18px] p-3 text-xs sm:text-sm text-[#d5ede3] flex items-start gap-2">
                    <span className="text-[#a3e635] mt-0.5" aria-hidden="true">
                      💡
                    </span>
                    <span>
                      <strong className="text-[#ecfdf5]">Why this:</strong> {currentNow.reason}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={Boolean(startingActivityId)}
                  onMouseEnter={() => setIsHoveringStartNow(true)}
                  onMouseLeave={() => setIsHoveringStartNow(false)}
                  onFocus={() => setIsHoveringStartNow(true)}
                  onBlur={() => setIsHoveringStartNow(false)}
                  onClick={() => handleStart(currentNow.activity.id, 'now')}
                  className={`w-full py-3.5 px-6 rounded-full font-extrabold text-base transition-all shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b2a22] focus-visible:ring-[#a3e635] disabled:opacity-50 motion-reduce:transition-none ${
                    nowDone
                      ? 'bg-[#6ee7b7] hover:bg-[#a3e635] text-[#0b2a22]'
                      : 'bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22]'
                  }`}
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

      {/* 4. "Next, when you're ready": horizontally swipeable on mobile, 2-col grid on desktop */}
      {currentNext.length > 0 && (
        <section
          aria-label="Next, when you're ready"
          data-testid="next-section"
          data-highlighted={nowDone ? 'true' : 'false'}
          className={`space-y-3 rounded-[28px] transition-all duration-300 motion-reduce:transition-none ${
            nowDone
              ? 'forest-glass p-4 sm:p-5 border-2 border-[#a3e635]/60 ring-2 ring-[#a3e635]/25'
              : 'bg-transparent p-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-base sm:text-lg font-extrabold text-[#ecfdf5] flex items-center gap-2">
              <span aria-hidden="true">🪜</span>
              <span>Next, when you&apos;re ready</span>
            </h3>
            <div className="flex items-center gap-2">
              <span className="sm:hidden text-[11px] font-medium text-[#a7c4b8]">
                Swipe cards →
              </span>
              {nowDone && (
                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-[#a3e635] text-[#0b2a22]">
                  Up next
                </span>
              )}
            </div>
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-2 -mx-4 px-4 no-scrollbar sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 sm:overflow-visible">
            {currentNext.map((item) => {
              const { activity, reason, by } = item;
              const typeBadge = getTypeBadge(activity.type);
              const isStarting = startingActivityId === activity.id;

              return (
                <div
                  key={activity.id}
                  data-testid="next-card"
                  className={`min-w-[85%] sm:min-w-0 snap-center shrink-0 forest-glass p-5 shadow-lg flex flex-col justify-between transition-all duration-200 motion-reduce:transition-none ${
                    highlightCards
                      ? 'border-[#6ee7b7] ring-2 ring-[#6ee7b7]/40'
                      : 'hover:border-white/30'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border ${typeBadge.color}`}
                        >
                          <span>{typeBadge.icon}</span>
                          <span>{typeBadge.label}</span>
                        </span>
                        <span className="text-xs font-medium text-[#a7c4b8] bg-white/[0.08] px-2.5 py-0.5 rounded-full">
                          {item.customization?.duration_minutes ?? activity.duration_minutes} min
                        </span>
                        {item.target_concern_titles && item.target_concern_titles.length > 0 && (
                          <span className="text-[11px] font-medium text-[#d5ede3] bg-white/[0.06] px-2 py-0.5 rounded-full">
                            For: {item.target_concern_titles[0]}
                          </span>
                        )}
                      </div>

                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          by === 'ai'
                            ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                            : 'bg-white/10 text-[#ecfdf5] border-white/20'
                        }`}
                      >
                        {by === 'ai' ? 'AI' : 'Rules'}
                      </span>
                    </div>

                    <h4 className="text-lg font-extrabold text-[#ecfdf5] mb-1.5">
                      {activity.title}
                    </h4>
                    <p className="text-[#a7c4b8] text-sm leading-relaxed mb-3">
                      {activity.description}
                    </p>

                    <div className="bg-[#071f19]/50 border border-white/10 rounded-[18px] p-3 text-xs sm:text-sm text-[#d5ede3] mb-4 flex items-start gap-2">
                      <span className="text-[#a3e635] mt-0.5" aria-hidden="true">
                        💡
                      </span>
                      <span>
                        <strong className="text-[#ecfdf5]">Why this:</strong> {reason}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(startingActivityId)}
                    onClick={() => handleStart(activity.id, 'next')}
                    className="w-full px-5 py-2.5 rounded-full bg-white/12 hover:bg-[#6ee7b7] text-[#ecfdf5] hover:text-[#0b2a22] border border-white/20 hover:border-transparent font-bold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] disabled:opacity-50"
                  >
                    {isStarting ? 'Starting...' : 'Start Activity →'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. "Later today": expandable accordions + tick + "x of 3 done" ring */}
      {(effectiveActionSteps.length > 0 || effectiveNextStep) && (
        <section aria-label="Later today" className="space-y-4">
          <div className="forest-glass p-5 sm:p-6 shadow-lg space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h3 className="text-base sm:text-lg font-extrabold text-[#ecfdf5] flex items-center gap-2">
                <span aria-hidden="true">🗓️</span>
                <span>Later today</span>
              </h3>

              <div className="flex items-center gap-3">
                {/* "x of 3 done" ring indicator */}
                {effectiveActionSteps.length > 0 && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6ee7b7]">
                    <svg className="w-7 h-7 -rotate-90" viewBox="0 0 28 28" aria-hidden="true">
                      <circle
                        cx="14"
                        cy="14"
                        r={laterRadius}
                        fill="none"
                        stroke="rgba(255,255,255,0.16)"
                        strokeWidth="3"
                      />
                      <circle
                        cx="14"
                        cy="14"
                        r={laterRadius}
                        fill="none"
                        stroke="#a3e635"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeDasharray={laterCirc}
                        strokeDashoffset={laterOffset}
                        className="transition-all duration-300 motion-reduce:transition-none"
                      />
                    </svg>
                    <span>
                      {doneCount} of {laterTotal} done
                    </span>
                  </div>
                )}

                <span
                  className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    laterSource === 'ai'
                      ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                      : 'bg-white/10 text-[#ecfdf5] border-white/20'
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
                      ? { label: 'Now', color: 'bg-amber-400/15 text-amber-200 border-amber-300/35' }
                      : step.time === 'today'
                      ? { label: 'Today', color: 'bg-[#6ee7b7]/15 text-[#6ee7b7] border-[#6ee7b7]/35' }
                      : {
                          label: 'This week',
                          color: 'bg-sky-400/15 text-sky-200 border-sky-300/35',
                        };

                  return (
                    <div
                      key={idx}
                      data-testid="later-step-card"
                      className={`rounded-[22px] border transition-colors ${
                        isStepDone
                          ? 'bg-[#a3e635]/10 border-[#a3e635]/40'
                          : 'bg-[#071f19]/50 border-white/12'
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
                          className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-extrabold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] ${
                            isStepDone
                              ? 'bg-[#a3e635] border-[#a3e635] text-[#0b2a22]'
                              : 'border-white/35 text-transparent hover:border-[#6ee7b7]'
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
                          className="flex-1 flex items-center justify-between gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded-lg px-1 py-0.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${timeChip.color}`}
                            >
                              {timeChip.label}
                            </span>
                            <h4
                              className={`font-bold text-xs sm:text-sm leading-snug ${
                                isStepDone ? 'line-through text-[#a7c4b8]' : 'text-[#ecfdf5]'
                              }`}
                            >
                              {step.step}
                            </h4>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`text-xs text-[#a7c4b8] transition-transform duration-200 motion-reduce:transition-none ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          >
                            ▾
                          </span>
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="px-4 pb-4 pl-13 text-xs sm:text-sm text-[#d5ede3] leading-relaxed">
                          {step.detail}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-[11px] text-[#a7c4b8] text-center pt-2 border-t border-white/10">
              These are everyday coping ideas, not medical, legal or professional advice.
            </p>

            {deferredConcerns.length > 0 && (
              <div className="rounded-2xl bg-[#071f19]/55 border border-[#6ee7b7]/25 p-3.5 text-xs space-y-1">
                <p className="font-bold text-[#6ee7b7]">
                  Nighttime deferral option (your choice)
                </p>
                {deferredConcerns.map((d) => (
                  <p key={d.concern_id} className="text-[#d5ede3]">
                    <strong>{d.title}:</strong> {d.reason}
                  </p>
                ))}
              </div>
            )}
          </div>

          {effectiveNextStep && (
            <section
              aria-label="One small step for today"
              className="forest-glass p-5 border border-[#6ee7b7]/30 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#6ee7b7] text-sm font-bold">
                  <span aria-hidden="true">✨</span>
                  <span>One small step for today</span>
                </div>
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    laterSource === 'ai'
                      ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                      : 'bg-white/10 text-[#ecfdf5] border-white/20'
                  }`}
                >
                  {laterSource === 'ai' ? 'AI' : 'Rules'}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#ecfdf5]">{effectiveNextStep}</p>
            </section>
          )}
        </section>
      )}

      {/* 6. Follow-up Chat Panel: Want to adjust these? */}
      <section aria-label="Adjust recommendations chat" className="forest-glass p-5 sm:p-6 shadow-lg space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-base sm:text-lg font-extrabold text-[#ecfdf5] flex items-center gap-2">
              <span aria-hidden="true">💬</span>
              <span>Want to adjust these?</span>
            </h3>
            <p className="text-xs text-[#a7c4b8]">
              Refine Right now and Next activities with quick requests or short notes.
            </p>
          </div>
          <span
            className={`text-xs font-semibold px-3 py-1 rounded-full border shrink-0 ${
              chatMessages.length >= 6
                ? 'bg-amber-400/15 text-amber-200 border-amber-300/40'
                : 'bg-white/10 text-[#ecfdf5] border-white/20'
            }`}
          >
            {chatMessages.length}/6 messages
          </span>
        </div>

        {/* Quick-reply chips */}
        <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Quick adjustment chips">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={isChatLoading || chatMessages.length >= 6}
              onClick={() => handleSendMessage(chip)}
              className="text-xs font-semibold px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-[#6ee7b7]/20 hover:text-[#6ee7b7] hover:border-[#6ee7b7]/40 border border-white/15 text-[#ecfdf5] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] disabled:opacity-40 disabled:pointer-events-none"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Conversation Message List */}
        {chatMessages.length > 0 && (
          <div
            aria-live="polite"
            className="space-y-3 pt-3 border-t border-white/10 max-h-72 overflow-y-auto"
          >
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl p-3.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#6ee7b7] text-[#0b2a22] font-medium rounded-br-xs'
                      : 'bg-[#071f19]/70 text-[#ecfdf5] rounded-bl-xs border border-white/15'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10px] font-bold text-[#6ee7b7] uppercase tracking-wider">
                        Mindora Coach
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          msg.personalised_by === 'ai'
                            ? 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40'
                            : 'bg-white/10 text-[#ecfdf5] border-white/20'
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
          <div aria-live="polite" className="flex items-center gap-2 text-xs text-[#6ee7b7] italic py-1">
            <span className="animate-spin motion-reduce:animate-none">🌀</span>
            <span>Adjusting your suggestions...</span>
          </div>
        )}

        {chatError && (
          <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-300/40 text-rose-100 text-xs">
            {chatError}
          </div>
        )}

        {chatMessages.length >= 6 ? (
          <p className="text-xs text-amber-200 bg-amber-400/15 p-3 rounded-2xl border border-amber-300/35 text-center">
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
            <div className="relative">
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
                className="w-full pl-4 pr-24 py-3 rounded-2xl border border-white/15 bg-[#071f19]/60 text-sm text-[#ecfdf5] placeholder:text-[#a7c4b8]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] focus-visible:border-transparent disabled:opacity-50"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                <span className="text-[10px] text-[#a7c4b8] pr-1">{inputText.length}/300</span>
                <button
                  type="submit"
                  disabled={!inputText.trim() || isChatLoading || chatMessages.length >= 6}
                  className="px-3.5 py-1.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] disabled:opacity-40 text-[#0b2a22] text-xs font-extrabold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
                  aria-label="Send message"
                >
                  Send
                </button>
              </div>
            </div>
          </form>
        )}

        <p className="text-[11px] text-[#a7c4b8] text-center pt-2 border-t border-white/10">
          This chat only adjusts your suggestions. It isn&apos;t therapy or an emergency service.
        </p>
      </section>

      {/* Optional Just Listen & Human Support access inside support experience */}
      <div className="forest-glass p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[#d5ede3]">
          Prefer calm reflective listening without suggestions?
        </span>
        <Link
          href="/thought-clarity?mode=just_listen"
          className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-[#ecfdf5] font-bold"
        >
          Just Listen →
        </Link>
      </div>

      <HumanSupportCard compact />

      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-[#a7c4b8] hover:text-[#ecfdf5] underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded"
        >
          ← Back to check-in
        </button>

        <Link
          href="/dashboard"
          className="text-sm font-bold text-[#6ee7b7] hover:text-[#a3e635] underline transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded"
        >
          View Dashboard →
        </Link>
      </div>
    </div>
  );
}
