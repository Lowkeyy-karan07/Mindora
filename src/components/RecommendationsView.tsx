'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ChatMessage,
  ChatResponse,
  Need,
  PlanNextItem,
  PlanNowItem,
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
  { display: 'Shorter', send: 'Shorter please', aria: 'Shorter please' },
  { display: 'No breathing', send: 'No breathing exercises', aria: 'No breathing exercises' },
  { display: 'Something different', send: 'Something different', aria: 'Something different' },
  { display: 'Why these?', send: 'Why these?', aria: 'Why these?' },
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
  const [windDownMode, setWindDownMode] = useState<boolean>(false);
  const [completedLaterSteps, setCompletedLaterSteps] = useState<Record<number, boolean>>({});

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

  const [currentNow, setCurrentNow] = useState<PlanNowItem | undefined>(fallbackNow);
  const [currentNext, setCurrentNext] = useState<PlanNextItem[]>(fallbackNext);
  const [isRelaxed, setIsRelaxed] = useState<boolean>(constraintsRelaxed);
  const [nowDone, setNowDone] = useState<boolean>(initialNowDone);
  const [highlightCards, setHighlightCards] = useState<boolean>(false);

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
    relaxedFlag?: boolean
  ) => {
    try {
      const updatedPlan: WellbeingPlan | undefined = plan
        ? {
            ...plan,
            now: updatedNow || currentNow || plan.now,
            next: updatedNext || currentNext || plan.next,
          }
        : undefined;

      sessionStorage.setItem(
        ACTIVE_PLAN_STORAGE_KEY,
        JSON.stringify({
          checkinId,
          plan: updatedPlan,
          recommendations: updatedPlan
            ? [
                {
                  activity: updatedPlan.now.activity,
                  reason: updatedPlan.now.reason,
                  personalised_by: updatedPlan.now.by,
                },
                ...updatedPlan.next.map((n) => ({
                  activity: n.activity,
                  reason: n.reason,
                  personalised_by: n.by,
                })),
              ]
            : recommendations,
          acknowledgement: plan?.acknowledgement || acknowledgement,
          next_step: plan?.later?.next_step || next_step,
          need: need || plan?.understanding?.need || understanding?.need,
          understanding: plan?.understanding || understanding,
          situation: plan?.situation || situation,
          situation_by: plan?.situation_by || situation_by,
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
        router.push(`/activity/${sessionId}?stage=${stage}`);
      } else {
        throw new Error('Missing session identifier');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start activity');
      setStartingActivityId(null);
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
      } else if (data.recommendations && data.recommendations.length > 0) {
        updatedNowState = {
          activity: data.recommendations[0].activity,
          reason: data.recommendations[0].reason,
          instruction: currentNow?.instruction || data.recommendations[0].activity.description,
          by: data.recommendations[0].personalised_by,
        };
        setCurrentNow(updatedNowState);
      }

      if (data.next && data.next.length > 0) {
        updatedNextState = data.next;
        setCurrentNext(data.next);
      } else if (data.recommendations && data.recommendations.length > 1) {
        updatedNextState = data.recommendations.slice(1, 3).map((r) => ({
          activity: r.activity,
          reason: r.reason,
          by: r.personalised_by,
        }));
        setCurrentNext(updatedNextState);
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
          color: 'bg-[#7aa2ff]/15 text-[#e8ecff] border-[#7aa2ff]/40',
          icon: '🌬️',
        };
      case 'grounding':
        return {
          label: 'Grounding',
          color: 'bg-emerald-500/15 text-emerald-100 border-emerald-400/35',
          icon: '🌿',
        };
      case 'journaling':
        return {
          label: 'Journaling',
          color: 'bg-[#fde68a]/15 text-[#fde68a] border-[#fde68a]/35',
          icon: '📝',
        };
      case 'break':
        return {
          label: 'Quick Break',
          color: 'bg-indigo-500/20 text-[#e8ecff] border-indigo-400/40',
          icon: '☕',
        };
      default:
        return {
          label: type,
          color: 'bg-[#151c36] text-[#e8ecff] border-[#2a3560]',
          icon: '✨',
        };
    }
  };

  const effectiveAck = plan?.acknowledgement || acknowledgement;
  const ackSource = plan?.acknowledgement_by || currentNow?.by || 'rules';
  const effectiveNeed = need || plan?.understanding?.need || understanding?.need;
  const effectiveWhyOrder = plan?.why_this_order;
  const whyOrderSource = plan?.why_this_order_by || ackSource;
  const effectiveSituation = plan?.situation || situation;
  const sitSource = plan?.situation_by || situation_by || 'rules';
  const effectiveActionSteps = plan?.later?.action_steps || effectiveSituation?.action_steps || [];
  const effectiveNextStep = plan?.later?.next_step || next_step;
  const laterSource = plan?.later?.by || sitSource;
  const isNoteInterpreted = Boolean(
    hasNote &&
      (plan?.note_interpreted ?? (ackSource === 'ai' || sitSource === 'ai'))
  );

  const anyLaterChecked = Object.values(completedLaterSteps).some(Boolean);
  // Active stop: 0 = Right now, 1 = Next, 2 = Later today
  const activeStopIndex = anyLaterChecked ? 2 : nowDone ? 1 : 0;
  const timelineFillHeight = activeStopIndex === 2 ? '92%' : activeStopIndex === 1 ? '54%' : '18%';

  return (
    <div
      className={`space-y-6 animate-night-in rounded-3xl transition-colors duration-300 motion-reduce:transition-none ${
        windDownMode ? 'night-winddown-dim p-3 sm:p-5 border border-[#2a3560]' : ''
      }`}
    >
      {/* Header + Sleep Wind-down Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#e8ecff]">
            Your personal wellbeing plan
          </h2>
          {hasNote && isNoteInterpreted && (
            <p className="text-[#9aa6d1] text-xs sm:text-sm font-medium">
              Based on what you wrote and how you feel
            </p>
          )}
          {hasNote && !isNoteInterpreted && (
            <p className="text-[#9aa6d1] text-xs sm:text-sm font-medium">
              Turn on AI mode to get suggestions based on your note.
            </p>
          )}
        </div>

        <button
          type="button"
          aria-pressed={windDownMode}
          onClick={() => setWindDownMode((v) => !v)}
          className={`self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff] cursor-pointer ${
            windDownMode
              ? 'bg-[#fde68a] text-[#0b1020] border-[#fde68a]'
              : 'bg-[#151c36] text-[#e8ecff] border-[#2a3560] hover:border-[#7aa2ff]'
          }`}
        >
          <span aria-hidden="true">🌘</span>
          <span>{windDownMode ? 'Sleep wind-down: on' : 'Sleep wind-down mode'}</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-950/60 border border-rose-400/50 text-rose-100 text-sm text-center">
          {error}
        </div>
      )}

      {/* 1. Acknowledgement (hidden in wind-down focus mode) */}
      {!windDownMode && effectiveAck && (
        <section aria-label="Reflection" className="night-card rounded-3xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#fde68a] text-sm font-semibold">
              <span aria-hidden="true">🌙</span>
              <span>A gentle reflection for you</span>
            </div>
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                ackSource === 'ai'
                  ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                  : 'bg-[#0b1020] border-[#2a3560] text-[#9aa6d1]'
              }`}
            >
              {ackSource === 'ai' ? 'AI' : 'Rules'}
            </span>
          </div>

          <p className="text-sm sm:text-base leading-relaxed text-[#e8ecff]">{effectiveAck}</p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {effectiveNeed && (
              <span
                data-testid="need-tag"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#1a2347] text-[#e8ecff] border border-[#2a3560]"
              >
                <span aria-hidden="true">🎯</span>
                <span>
                  Looks like you need: <strong className="capitalize text-[#fde68a]">{effectiveNeed}</strong>
                </span>
              </span>
            )}
          </div>

          {effectiveWhyOrder && (
            <div className="pt-3 border-t border-[#2a3560] flex items-start justify-between gap-2 text-xs text-[#9aa6d1] leading-relaxed">
              <p>
                <strong className="text-[#e8ecff]">Why this order:</strong> {effectiveWhyOrder}
              </p>
              <span
                className={`shrink-0 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  whyOrderSource === 'ai'
                    ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                    : 'bg-[#0b1020] border-[#2a3560] text-[#9aa6d1]'
                }`}
              >
                {whyOrderSource === 'ai' ? 'AI' : 'Rules'}
              </span>
            </div>
          )}
        </section>
      )}

      {/* 2. "Your situation" card (hidden in wind-down focus mode) */}
      {!windDownMode && effectiveSituation && (
        <section aria-label="Your situation" className="night-card rounded-3xl p-5 sm:p-6 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#e8ecff] font-bold text-base sm:text-lg">
              <span aria-hidden="true">🧭</span>
              <span>Your situation</span>
            </div>
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                sitSource === 'ai'
                  ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                  : 'bg-[#0b1020] border-[#2a3560] text-[#9aa6d1]'
              }`}
            >
              {sitSource === 'ai' ? 'AI-written' : 'Template'}
            </span>
          </div>

          <p className="text-sm sm:text-base text-[#e8ecff] leading-relaxed font-medium">
            {effectiveSituation.summary}
          </p>

          {effectiveSituation.what_is_in_your_control && (
            <div className="bg-[#0b1020]/75 border border-[#2a3560] rounded-2xl p-3.5 text-xs sm:text-sm text-[#9aa6d1] flex items-start gap-2.5">
              <span className="text-[#7aa2ff] text-base leading-none mt-0.5" aria-hidden="true">
                ✦
              </span>
              <div>
                <strong className="font-semibold text-[#e8ecff] block mb-0.5">
                  What&apos;s in your control:
                </strong>
                <span className="leading-relaxed">
                  {effectiveSituation.what_is_in_your_control}
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {!windDownMode && isRelaxed && (
        <div
          role="status"
          className="px-4 py-2.5 rounded-2xl bg-[#151c36] border border-[#fde68a]/35 text-xs text-[#fde68a] text-center"
        >
          We loosened a filter slightly so your Right now and Next options stay gentle and balanced.
        </div>
      )}

      {/* VERTICAL TIMELINE WITH THREE STOPS: Right now -> Next -> Later today */}
      <div className={`relative ${!windDownMode ? 'pl-6 sm:pl-8' : ''} space-y-6`}>
        {!windDownMode && (
          <>
            {/* Track background rail */}
            <div
              aria-hidden="true"
              className="absolute left-2 sm:left-2.5 top-3 bottom-6 w-0.5 bg-[#2a3560] rounded-full"
            />
            {/* Animated lit progress rail */}
            <div
              aria-hidden="true"
              className="absolute left-2 sm:left-2.5 top-3 w-0.5 bg-gradient-to-b from-[#fde68a] to-[#7aa2ff] rounded-full transition-all duration-500 motion-reduce:transition-none"
              style={{ height: timelineFillHeight }}
            />
          </>
        )}

        {/* STOP 1: "Right now (about 1–2 minutes)" */}
        {currentNow && (!windDownMode || !nowDone) && (
          <section aria-label="Right now" className="relative space-y-3">
            {!windDownMode && (
              <span
                aria-hidden="true"
                className={`absolute -left-6 sm:-left-8 top-1.5 w-4 h-4 rounded-full border-2 transition-all duration-300 ${
                  !nowDone
                    ? 'bg-[#fde68a] border-[#e8ecff] shadow-[0_0_14px_rgba(253,230,138,0.8)]'
                    : 'bg-[#7aa2ff] border-[#0b1020]'
                }`}
              />
            )}

            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold text-[#e8ecff] flex items-center gap-2">
                <span aria-hidden="true">⚡</span>
                <span>Right now (about 1–2 minutes)</span>
              </h3>
              <div className="flex items-center gap-2">
                {nowDone && (
                  <span
                    data-testid="now-done-badge"
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-100 border border-emerald-400/40"
                  >
                    ✓ Done
                  </span>
                )}
                <span
                  className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    currentNow.by === 'ai'
                      ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                      : 'bg-[#151c36] border-[#2a3560] text-[#9aa6d1]'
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
                  className={`rounded-3xl p-5 sm:p-6 night-card transition-all duration-200 motion-reduce:transition-none space-y-4 ${
                    highlightCards
                      ? 'border-[#7aa2ff] ring-2 ring-[#7aa2ff]/40'
                      : !nowDone
                      ? 'border-[#7aa2ff]/70 shadow-[0_0_28px_-12px_rgba(122,162,255,0.45)]'
                      : 'border-[#2a3560]'
                  }`}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${typeBadge.color}`}
                    >
                      <span>{typeBadge.icon}</span>
                      <span>{typeBadge.label}</span>
                    </span>
                    <span className="text-xs font-semibold text-[#fde68a] bg-[#0b1020] border border-[#2a3560] px-2.5 py-0.5 rounded-full">
                      {currentNow.activity.duration_minutes} min • Quick relief
                    </span>
                  </div>

                  <div className="space-y-3">
                    <h4 className="text-xl sm:text-2xl font-extrabold text-[#e8ecff]">
                      {currentNow.activity.title}
                    </h4>
                    <div className="bg-[#0b1020]/75 border border-[#2a3560] rounded-2xl p-4 text-sm sm:text-base text-[#e8ecff] leading-relaxed">
                      {currentNow.instruction}
                    </div>
                    <div className="text-xs sm:text-sm text-[#9aa6d1] flex items-start gap-2">
                      <span className="text-[#fde68a] mt-0.5" aria-hidden="true">
                        💡
                      </span>
                      <span>
                        <strong className="text-[#e8ecff]">Why this:</strong> {currentNow.reason}
                      </span>
                    </div>
                  </div>

                  {/* Single Large Pill CTA Button */}
                  <button
                    type="button"
                    disabled={Boolean(startingActivityId)}
                    onClick={() => handleStart(currentNow.activity.id, 'now')}
                    className={`w-full py-4 px-8 rounded-full font-bold text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#151c36] focus-visible:ring-[#fde68a] disabled:opacity-50 cursor-pointer ${
                      nowDone
                        ? 'bg-[#1a2347] hover:bg-[#232f5c] text-[#e8ecff] border border-[#7aa2ff]/50'
                        : 'bg-[#7aa2ff] hover:bg-[#93b4ff] text-[#0b1020]'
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

        {/* STOP 2: "Next, when you're ready" */}
        {currentNext.length > 0 && (!windDownMode || nowDone) && (
          <section
            aria-label="Next, when you're ready"
            data-testid="next-section"
            data-highlighted={nowDone ? 'true' : 'false'}
            className={`relative space-y-3 rounded-3xl transition-all duration-300 motion-reduce:transition-none ${
              nowDone
                ? 'p-4 sm:p-5 bg-[#1a2347]/65 border border-[#7aa2ff]/70 ring-1 ring-[#7aa2ff]/40'
                : 'p-0'
            }`}
          >
            {!windDownMode && (
              <span
                aria-hidden="true"
                className={`absolute -left-6 sm:-left-8 top-2 w-4 h-4 rounded-full border-2 transition-all duration-300 ${
                  nowDone
                    ? 'bg-[#fde68a] border-[#e8ecff] shadow-[0_0_14px_rgba(253,230,138,0.8)]'
                    : 'bg-[#151c36] border-[#2a3560]'
                }`}
              />
            )}

            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold text-[#e8ecff] flex items-center gap-2">
                <span aria-hidden="true">🪜</span>
                <span>Next, when you&apos;re ready</span>
              </h3>
              {nowDone && (
                <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-[#fde68a] text-[#0b1020]">
                  Up next
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {currentNext.map((item) => {
                const { activity, reason, by } = item;
                const typeBadge = getTypeBadge(activity.type);
                const isStarting = startingActivityId === activity.id;

                return (
                  <div
                    key={activity.id}
                    data-testid="next-card"
                    className={`night-card rounded-3xl p-5 flex flex-col justify-between transition-all duration-200 motion-reduce:transition-none ${
                      highlightCards ? 'border-[#7aa2ff] ring-2 ring-[#7aa2ff]/40' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${typeBadge.color}`}
                          >
                            <span>{typeBadge.icon}</span>
                            <span>{typeBadge.label}</span>
                          </span>
                          <span className="text-xs font-medium text-[#9aa6d1] bg-[#0b1020] border border-[#2a3560] px-2 py-0.5 rounded-full">
                            {activity.duration_minutes} min
                          </span>
                        </div>

                        <span
                          className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                            by === 'ai'
                              ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                              : 'bg-[#0b1020] border-[#2a3560] text-[#9aa6d1]'
                          }`}
                        >
                          {by === 'ai' ? 'AI' : 'Rules'}
                        </span>
                      </div>

                      <h4 className="text-lg font-bold text-[#e8ecff] mb-1.5">{activity.title}</h4>
                      <p className="text-[#9aa6d1] text-sm leading-relaxed mb-3">
                        {activity.description}
                      </p>

                      <div className="bg-[#0b1020]/70 border border-[#2a3560] rounded-2xl p-3 text-xs sm:text-sm text-[#9aa6d1] mb-4 flex items-start gap-2">
                        <span className="text-[#fde68a] mt-0.5" aria-hidden="true">
                          💡
                        </span>
                        <span>
                          <strong className="text-[#e8ecff]">Why this:</strong> {reason}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(startingActivityId)}
                      onClick={() => handleStart(activity.id, 'next')}
                      className="w-full px-5 py-3 rounded-full bg-[#1a2347] hover:bg-[#7aa2ff] text-[#e8ecff] hover:text-[#0b1020] border border-[#2a3560] font-semibold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff] disabled:opacity-50 cursor-pointer"
                    >
                      {isStarting ? 'Starting...' : 'Start Activity →'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* STOP 3: "Later today" */}
        {!windDownMode && (effectiveActionSteps.length > 0 || effectiveNextStep) && (
          <section aria-label="Later today" className="relative space-y-4">
            <span
              aria-hidden="true"
              className={`absolute -left-6 sm:-left-8 top-6 w-4 h-4 rounded-full border-2 transition-all duration-300 ${
                anyLaterChecked
                  ? 'bg-[#fde68a] border-[#e8ecff] shadow-[0_0_14px_rgba(253,230,138,0.8)]'
                  : 'bg-[#151c36] border-[#2a3560]'
              }`}
            />

            <div className="night-card rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base sm:text-lg font-bold text-[#e8ecff] flex items-center gap-2">
                  <span aria-hidden="true">🗓️</span>
                  <span>Later today</span>
                </h3>
                <span
                  className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    laterSource === 'ai'
                      ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                      : 'bg-[#0b1020] border-[#2a3560] text-[#9aa6d1]'
                  }`}
                >
                  {laterSource === 'ai' ? 'AI-written' : 'Template'}
                </span>
              </div>

              {effectiveActionSteps.length > 0 && (
                <div className="grid sm:grid-cols-3 gap-3">
                  {effectiveActionSteps.map((step, idx) => {
                    const checked = Boolean(completedLaterSteps[idx]);
                    const timeChip =
                      step.time === 'now'
                        ? { label: 'Now', color: 'bg-[#fde68a]/15 text-[#fde68a] border-[#fde68a]/35' }
                        : step.time === 'today'
                        ? { label: 'Today', color: 'bg-[#7aa2ff]/15 text-[#7aa2ff] border-[#7aa2ff]/40' }
                        : {
                            label: 'This week',
                            color: 'bg-[#1a2347] text-[#9aa6d1] border-[#2a3560]',
                          };

                    return (
                      <div
                        key={idx}
                        data-testid="later-step-card"
                        onClick={() =>
                          setCompletedLaterSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        className={`rounded-2xl p-3.5 border transition-colors cursor-pointer space-y-2 ${
                          checked
                            ? 'bg-emerald-500/10 border-emerald-400/40'
                            : 'bg-[#0b1020]/70 border-[#2a3560] hover:border-[#7aa2ff]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${timeChip.color}`}
                          >
                            {timeChip.label}
                          </span>
                          <span className="text-xs text-[#9aa6d1]">{checked ? '✓' : '○'}</span>
                        </div>
                        <h4
                          className={`font-bold text-xs sm:text-sm leading-snug ${
                            checked ? 'line-through text-[#9aa6d1]' : 'text-[#e8ecff]'
                          }`}
                        >
                          {step.step}
                        </h4>
                        <p className="text-xs text-[#9aa6d1] leading-relaxed">{step.detail}</p>
                      </div>
                    );
                  })}
                </div>
              )}

              <p className="text-[11px] text-[#9aa6d1] text-center pt-2 border-t border-[#2a3560]">
                These are everyday coping ideas, not medical, legal or professional advice.
              </p>
            </div>

            {effectiveNextStep && (
              <section
                aria-label="One small step for today"
                className="night-card rounded-3xl p-5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#fde68a] text-sm font-semibold">
                    <span aria-hidden="true">✨</span>
                    <span>One small step for today</span>
                  </div>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                      laterSource === 'ai'
                        ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                        : 'bg-[#0b1020] border-[#2a3560] text-[#9aa6d1]'
                    }`}
                  >
                    {laterSource === 'ai' ? 'AI' : 'Rules'}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-[#e8ecff]">{effectiveNextStep}</p>
              </section>
            )}
          </section>
        )}
      </div>

      {/* Follow-up Chat Panel Docked at Bottom */}
      {!windDownMode && (
        <section
          aria-label="Adjust recommendations chat"
          className="night-card rounded-3xl p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#e8ecff] flex items-center gap-2">
                <span>💬</span>
                <span>Want to adjust these?</span>
              </h3>
              <p className="text-xs text-[#9aa6d1]">
                Refine Right now and Next activities gently.
              </p>
            </div>
            <span
              className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                chatMessages.length >= 6
                  ? 'bg-[#fde68a]/15 text-[#fde68a] border-[#fde68a]/40'
                  : 'bg-[#0b1020] text-[#9aa6d1] border-[#2a3560]'
              }`}
            >
              {chatMessages.length}/6 messages
            </span>
          </div>

          {/* Quick-reply chips */}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick adjustment chips">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.send}
                type="button"
                aria-label={chip.aria}
                disabled={isChatLoading || chatMessages.length >= 6}
                onClick={() => handleSendMessage(chip.send)}
                className="text-xs font-medium px-3 py-1.5 rounded-full bg-[#0b1020] hover:bg-[#1a2347] hover:border-[#7aa2ff] border border-[#2a3560] text-[#e8ecff] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              >
                {chip.display}
              </button>
            ))}
          </div>

          {/* Calm Bubbles Reply List */}
          {chatMessages.length > 0 && (
            <div
              aria-live="polite"
              className="space-y-2.5 pt-2 border-t border-[#2a3560] max-h-64 overflow-y-auto"
            >
              {chatMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl p-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-[#7aa2ff] text-[#0b1020] font-medium rounded-br-xs'
                        : 'bg-[#0b1020]/85 text-[#e8ecff] rounded-bl-xs border border-[#2a3560]'
                    }`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-bold text-[#fde68a] uppercase tracking-wider">
                          Mindora Coach
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full border ${
                            msg.personalised_by === 'ai'
                              ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/45 text-[#e8ecff]'
                              : 'bg-[#151c36] border-[#2a3560] text-[#9aa6d1]'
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
            <div aria-live="polite" className="flex items-center gap-2 text-xs text-[#9aa6d1] italic py-1">
              <span className="animate-spin motion-reduce:animate-none">🌙</span>
              <span>Adjusting your suggestions...</span>
            </div>
          )}

          {chatError && (
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-400/50 text-rose-100 text-xs">
              {chatError}
            </div>
          )}

          {chatMessages.length >= 6 ? (
            <p className="text-xs text-[#fde68a] bg-[#0b1020] p-2.5 rounded-xl border border-[#fde68a]/35 text-center">
              You have reached the 6-message adjustment limit. Please choose an activity above to begin your practice.
            </p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              autoComplete="off"
              className="pt-1"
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
                  placeholder="Type a request (e.g., 'no breathing', 'short')..."
                  className="w-full pl-4 pr-28 py-2.5 rounded-full bg-[#0b1020] border border-[#2a3560] text-sm text-[#e8ecff] placeholder:text-[#9aa6d1]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff] disabled:opacity-50"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  <span className="text-[10px] text-[#9aa6d1] pr-1 tabular-nums">{inputText.length}/300</span>
                  <button
                    type="submit"
                    disabled={!inputText.trim() || isChatLoading || chatMessages.length >= 6}
                    className="px-3 py-1 rounded-full bg-[#7aa2ff] hover:bg-[#93b4ff] disabled:opacity-40 text-[#0b1020] text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fde68a]"
                    aria-label="Send message"
                  >
                    Send
                  </button>
                </div>
              </div>
            </form>
          )}

          <p className="text-[11px] text-[#9aa6d1] text-center pt-2 border-t border-[#2a3560]">
            This chat only adjusts your suggestions. It isn&apos;t therapy or an emergency service.
          </p>
        </section>
      )}

      <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-[#9aa6d1] hover:text-[#e8ecff] underline transition-colors cursor-pointer"
        >
          ← Back to check-in
        </button>

        <Link
          href="/dashboard"
          className="text-sm font-semibold text-[#7aa2ff] hover:text-[#fde68a] underline transition-colors"
        >
          View Dashboard →
        </Link>
      </div>
    </div>
  );
}
