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
  'Shorter please',
  'No breathing exercises',
  'Something different',
  'Why these?',
];

const ACTIVE_PLAN_STORAGE_KEY = 'mindora_active_plan';

function renderActivityScene(type: string) {
  switch (type) {
    case 'breathing':
      return (
        <svg viewBox="0 0 240 84" className="w-full h-20" aria-hidden="true">
          <defs>
            <linearGradient id="cardSkyBreath" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="60%" stopColor="#4c1d95" />
              <stop offset="100%" stopColor="#831843" />
            </linearGradient>
          </defs>
          <rect width="240" height="84" rx="14" fill="url(#cardSkyBreath)" />
          <circle cx="192" cy="24" r="12" fill="#fbcfe8" fillOpacity="0.88" />
          <circle cx="192" cy="24" r="20" fill="#f472b6" fillOpacity="0.22" />
          <path d="M0 64 Q65 44 130 58 T240 52 L240 84 L0 84 Z" fill="#1e1b4b" fillOpacity="0.85" />
          <path d="M22 69 Q75 63 130 69 T220 69" stroke="#818cf8" strokeOpacity="0.5" strokeWidth="2" fill="none" />
        </svg>
      );
    case 'grounding':
      return (
        <svg viewBox="0 0 240 84" className="w-full h-20" aria-hidden="true">
          <defs>
            <linearGradient id="cardSkyGround" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#4338ca" />
            </linearGradient>
          </defs>
          <rect width="240" height="84" rx="14" fill="url(#cardSkyGround)" />
          <path d="M0 70 L52 38 L108 62 L166 28 L240 60 L240 84 L0 84 Z" fill="#312e81" fillOpacity="0.7" />
          <path d="M0 75 L76 52 L145 72 L205 46 L240 68 L240 84 L0 84 Z" fill="#1e1b4b" fillOpacity="0.92" />
          <circle cx="44" cy="22" r="4" fill="#fb923c" />
        </svg>
      );
    case 'journaling':
      return (
        <svg viewBox="0 0 240 84" className="w-full h-20" aria-hidden="true">
          <defs>
            <linearGradient id="cardSkyJournal" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#311a69" />
              <stop offset="100%" stopColor="#9a3412" />
            </linearGradient>
          </defs>
          <rect width="240" height="84" rx="14" fill="url(#cardSkyJournal)" />
          <circle cx="120" cy="48" r="18" fill="#fb923c" fillOpacity="0.65" />
          <path d="M0 60 Q120 46 240 60 L240 84 L0 84 Z" fill="#1e1b4b" fillOpacity="0.88" />
          <path d="M72 72 H168" stroke="#f472b6" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 240 84" className="w-full h-20" aria-hidden="true">
          <defs>
            <linearGradient id="cardSkyBreak" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1e1b4b" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
          </defs>
          <rect width="240" height="84" rx="14" fill="url(#cardSkyBreak)" />
          <circle cx="176" cy="24" r="10" fill="#fde68a" fillOpacity="0.85" />
          <path d="M0 62 Q80 48 160 60 T240 54 L240 84 L0 84 Z" fill="#1e1b4b" fillOpacity="0.88" />
        </svg>
      );
  }
}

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
  const [heroExpanded, setHeroExpanded] = useState<boolean>(false);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [sheetOpen, setSheetOpen] = useState<boolean>(true);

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
    setSheetOpen(true);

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
          color: 'bg-[#6366f1]/30 text-[#e0e7ff] border-[#818cf8]/50',
          icon: '🌬️',
        };
      case 'grounding':
        return {
          label: 'Grounding',
          color: 'bg-emerald-500/20 text-emerald-100 border-emerald-400/45',
          icon: '🌿',
        };
      case 'journaling':
        return {
          label: 'Journaling',
          color: 'bg-[#fb923c]/25 text-[#ffedd5] border-[#fb923c]/50',
          icon: '📝',
        };
      case 'break':
        return {
          label: 'Quick Break',
          color: 'bg-[#f472b6]/25 text-[#fce7f3] border-[#f472b6]/50',
          icon: '☕',
        };
      default:
        return {
          label: type,
          color: 'bg-white/15 text-[#f5f3ff] border-white/25',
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

  const completedStepCount = effectiveActionSteps.filter((_, i) => checkedSteps[i]).length;
  const stepProgressPct =
    effectiveActionSteps.length > 0
      ? Math.round((completedStepCount / effectiveActionSteps.length) * 100)
      : 0;

  return (
    <div className="space-y-6 animate-dusk-in">
      {/* Explore Page Header */}
      <div className="text-center space-y-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[#fbcfe8]">
          ✦ Explore evening support
        </span>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#f5f3ff]">
          Your personal wellbeing plan
        </h2>
        {hasNote && isNoteInterpreted && (
          <p className="text-[#c4b5fd] text-xs sm:text-sm font-medium">
            Based on what you wrote and how you feel
          </p>
        )}
        {hasNote && !isNoteInterpreted && (
          <p className="text-[#c4b5fd] text-xs sm:text-sm font-medium">
            Turn on AI mode to get suggestions based on your note.
          </p>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-950/75 border border-rose-400/50 text-rose-100 text-sm text-center">
          {error}
        </div>
      )}

      {/* 1. Acknowledgement, "Looks like you need: X", and why_this_order */}
      {effectiveAck && (
        <section aria-label="Reflection" className="dusk-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#fbcfe8] text-sm font-semibold">
              <span aria-hidden="true">🌙</span>
              <span>A gentle reflection for you</span>
            </div>
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                ackSource === 'ai'
                  ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                  : 'bg-white/15 border-white/25 text-[#e9d5ff]'
              }`}
            >
              {ackSource === 'ai' ? 'AI' : 'Rules'}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-[#f5f3ff]/95">{effectiveAck}</p>

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {effectiveNeed && (
              <span
                data-testid="need-tag"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#6366f1]/30 text-[#e0e7ff] border border-[#818cf8]/50"
              >
                <span aria-hidden="true">🎯</span>
                <span>
                  Looks like you need: <strong className="capitalize">{effectiveNeed}</strong>
                </span>
              </span>
            )}
          </div>

          {effectiveWhyOrder && (
            <div className="pt-2.5 border-t border-white/15 flex items-start justify-between gap-2 text-xs text-[#e9d5ff] leading-relaxed">
              <p>
                <strong className="text-[#f5f3ff]">Why this order:</strong> {effectiveWhyOrder}
              </p>
              <span
                className={`shrink-0 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                  whyOrderSource === 'ai'
                    ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                    : 'bg-white/15 border-white/25 text-[#e9d5ff]'
                }`}
              >
                {whyOrderSource === 'ai' ? 'AI' : 'Rules'}
              </span>
            </div>
          )}
        </section>
      )}

      {/* 2. "Your situation" card */}
      {effectiveSituation && (
        <section aria-label="Your situation" className="dusk-card rounded-3xl p-5 sm:p-6 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#f5f3ff] font-bold text-base sm:text-lg">
              <span aria-hidden="true">🧭</span>
              <span>Your situation</span>
            </div>
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                sitSource === 'ai'
                  ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                  : 'bg-white/15 border-white/25 text-[#e9d5ff]'
              }`}
            >
              {sitSource === 'ai' ? 'AI-written' : 'Template'}
            </span>
          </div>

          <p className="text-sm text-[#f5f3ff]/95 leading-relaxed font-medium">
            {effectiveSituation.summary}
          </p>

          {effectiveSituation.what_is_in_your_control && (
            <div className="bg-indigo-950/55 border border-[#818cf8]/35 rounded-2xl p-3.5 text-xs sm:text-sm text-[#e0e7ff] flex items-start gap-2.5">
              <span className="text-[#fb923c] text-base leading-none mt-0.5" aria-hidden="true">
                ✦
              </span>
              <div>
                <strong className="font-semibold text-[#f5f3ff] block mb-0.5">
                  What&apos;s in your control:
                </strong>
                <span className="text-[#c4b5fd] leading-relaxed">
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
          className="px-4 py-2.5 rounded-2xl bg-[#fb923c]/20 border border-[#fb923c]/45 text-xs text-[#ffedd5] text-center"
        >
          We loosened a filter slightly so your Right now and Next options stay gentle and balanced.
        </div>
      )}

      {/* 3. Hero Card for "Right now (about 1–2 minutes)" with Play-to-Expand preview + Start now */}
      {currentNow && (
        <section aria-label="Right now" className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-base sm:text-lg font-bold text-[#f5f3ff] flex items-center gap-2">
              <span aria-hidden="true">⚡</span>
              <span>Right now (about 1–2 minutes)</span>
            </h3>
            <div className="flex items-center gap-2">
              {nowDone && (
                <span
                  data-testid="now-done-badge"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/25 text-emerald-100 border border-emerald-300/50"
                >
                  ✓ Done
                </span>
              )}
              <span
                className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  currentNow.by === 'ai'
                    ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                    : 'bg-white/15 border-white/25 text-[#e9d5ff]'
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
                className={`relative overflow-hidden rounded-3xl p-5 sm:p-6 dusk-card-deep transition-all duration-200 motion-reduce:transition-none space-y-4 ${
                  nowDone
                    ? 'border-emerald-300/60'
                    : highlightCards
                    ? 'border-[#f472b6] ring-2 ring-[#f472b6]/50'
                    : 'border-[#f472b6]/45'
                }`}
              >
                {/* Hero Twilight Lake Artwork Banner */}
                <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-indigo-950/60 p-4 flex items-center justify-between gap-3">
                  <div className="space-y-1.5 z-10">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${typeBadge.color}`}
                      >
                        <span>{typeBadge.icon}</span>
                        <span>{typeBadge.label}</span>
                      </span>
                      <span className="text-xs font-semibold text-[#ffedd5] bg-[#fb923c]/25 border border-[#fb923c]/45 px-2.5 py-0.5 rounded-full">
                        {currentNow.activity.duration_minutes} min • Quick relief
                      </span>
                    </div>
                    <h4 className="text-xl sm:text-2xl font-extrabold text-[#f5f3ff]">
                      {currentNow.activity.title}
                    </h4>
                  </div>

                  {/* Hero Play button that expands quick preview */}
                  <button
                    type="button"
                    onClick={() => setHeroExpanded((v) => !v)}
                    aria-expanded={heroExpanded}
                    aria-label={heroExpanded ? 'Collapse activity preview' : 'Expand activity preview'}
                    className="shrink-0 w-12 h-12 rounded-full bg-gradient-to-tr from-[#f472b6] to-[#fb923c] text-[#1e1b4b] flex items-center justify-center shadow-lg shadow-pink-500/30 hover:scale-105 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5f3ff]"
                  >
                    {heroExpanded ? (
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <rect x="6" y="5" width="4" height="14" rx="1" />
                        <rect x="14" y="5" width="4" height="14" rx="1" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5 translate-x-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                      </svg>
                    )}
                  </button>
                </div>

                <div className="bg-white/10 border border-white/15 rounded-2xl p-3.5 text-sm text-[#f5f3ff] font-medium leading-relaxed">
                  {currentNow.instruction}
                </div>

                {/* Expanded Inline Player Preview */}
                {heroExpanded && (
                  <div className="rounded-2xl bg-indigo-950/75 border border-[#f472b6]/40 p-4 space-y-2.5 animate-dusk-in">
                    <div className="flex items-center justify-between text-xs font-semibold text-[#fbcfe8]">
                      <span>Quick Guide Preview</span>
                      <span>{currentNow.activity.steps?.length || 1} gentle steps</span>
                    </div>
                    {currentNow.activity.steps && currentNow.activity.steps.length > 0 ? (
                      <ul className="space-y-1.5 text-xs text-[#e9d5ff]">
                        {currentNow.activity.steps.slice(0, 3).map((stepText, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-[#fb923c] font-bold">{idx + 1}.</span>
                            <span>{stepText}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[#e9d5ff]">{currentNow.activity.description}</p>
                    )}
                  </div>
                )}

                <div className="bg-indigo-950/50 border border-white/15 rounded-2xl p-3 text-xs sm:text-sm text-[#e9d5ff] flex items-start gap-2">
                  <span className="text-[#fb923c] mt-0.5" aria-hidden="true">
                    💡
                  </span>
                  <span>
                    <strong className="text-[#f5f3ff]">Why this:</strong> {currentNow.reason}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={Boolean(startingActivityId)}
                  onClick={() => handleStart(currentNow.activity.id, 'now')}
                  className={`w-full py-3.5 px-6 rounded-full font-bold text-base transition-all shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1e1b4b] focus-visible:ring-[#f472b6] disabled:opacity-50 cursor-pointer ${
                    nowDone
                      ? 'bg-emerald-400 hover:bg-emerald-300 text-[#0f2922]'
                      : 'bg-gradient-to-r from-[#f472b6] to-[#fb923c] hover:brightness-105 text-[#1e1b4b]'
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

      {/* 4. "Next, when you're ready": Horizontal scrollable carousel of illustrated cards */}
      {currentNext.length > 0 && (
        <section
          aria-label="Next, when you're ready"
          data-testid="next-section"
          data-highlighted={nowDone ? 'true' : 'false'}
          className={`space-y-3 rounded-3xl transition-all duration-300 motion-reduce:transition-none ${
            nowDone
              ? 'bg-[#6366f1]/20 border-2 border-[#f472b6]/70 p-4 sm:p-5'
              : 'p-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 px-1">
            <h3 className="text-base sm:text-lg font-bold text-[#f5f3ff] flex items-center gap-2">
              <span aria-hidden="true">⛰️</span>
              <span>Next, when you&apos;re ready</span>
            </h3>
            {nowDone && (
              <span className="text-xs font-bold px-3 py-0.5 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] text-[#1e1b4b]">
                Up next
              </span>
            )}
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory gap-4 pb-2 dusk-scroll-hidden sm:grid sm:grid-cols-2 sm:overflow-visible">
            {currentNext.map((item) => {
              const { activity, reason, by } = item;
              const typeBadge = getTypeBadge(activity.type);
              const isStarting = startingActivityId === activity.id;

              return (
                <div
                  key={activity.id}
                  data-testid="next-card"
                  className={`min-w-[85%] snap-center sm:min-w-0 dusk-card rounded-3xl p-4 sm:p-5 flex flex-col justify-between transition-all duration-200 motion-reduce:transition-none ${
                    highlightCards
                      ? 'border-[#f472b6] ring-2 ring-[#f472b6]/50'
                      : 'hover:border-white/30'
                  }`}
                >
                  <div>
                    <div className="mb-3 rounded-2xl overflow-hidden border border-white/10">
                      {renderActivityScene(activity.type)}
                    </div>

                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border ${typeBadge.color}`}
                        >
                          <span>{typeBadge.icon}</span>
                          <span>{typeBadge.label}</span>
                        </span>
                        <span className="text-xs font-medium text-[#e9d5ff] bg-white/10 border border-white/15 px-2 py-0.5 rounded-full">
                          {activity.duration_minutes} min
                        </span>
                      </div>

                      <span
                        className={`text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          by === 'ai'
                            ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                            : 'bg-white/10 border-white/20 text-[#c4b5fd]'
                        }`}
                      >
                        {by === 'ai' ? 'AI' : 'Rules'}
                      </span>
                    </div>

                    <h4 className="text-lg font-bold text-[#f5f3ff] mb-1.5">{activity.title}</h4>
                    <p className="text-[#c4b5fd] text-sm leading-relaxed mb-3">
                      {activity.description}
                    </p>

                    <div className="bg-indigo-950/55 border border-white/15 rounded-2xl p-3 text-xs sm:text-sm text-[#e9d5ff] mb-4 flex items-start gap-2">
                      <span className="text-[#fb923c] mt-0.5" aria-hidden="true">
                        💡
                      </span>
                      <span>
                        <strong className="text-[#f5f3ff]">Why this:</strong> {reason}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(startingActivityId)}
                    onClick={() => handleStart(activity.id, 'next')}
                    className="w-full px-5 py-2.5 rounded-full bg-white/15 hover:bg-gradient-to-r hover:from-[#f472b6] hover:to-[#fb923c] hover:text-[#1e1b4b] border border-white/25 text-[#f5f3ff] font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] disabled:opacity-50 cursor-pointer"
                  >
                    {isStarting ? 'Starting...' : 'Start Activity →'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. "Later today": Vertical list with tick-off checkboxes and progress bar */}
      {(effectiveActionSteps.length > 0 || effectiveNextStep) && (
        <section aria-label="Later today" className="space-y-4">
          <div className="dusk-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-bold text-[#f5f3ff] flex items-center gap-2">
                <span aria-hidden="true">🗓️</span>
                <span>Later today</span>
              </h3>
              <span
                className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                  laterSource === 'ai'
                    ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                    : 'bg-white/15 border-white/25 text-[#e9d5ff]'
                }`}
              >
                {laterSource === 'ai' ? 'AI-written' : 'Template'}
              </span>
            </div>

            {effectiveActionSteps.length > 0 && (
              <>
                {/* Small Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#c4b5fd]">
                    <span>Evening gentle checklist</span>
                    <span className="font-semibold text-[#f5f3ff] tabular-nums">
                      {completedStepCount} of {effectiveActionSteps.length} done
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] transition-all duration-300 motion-reduce:transition-none"
                      style={{ width: `${stepProgressPct}%` }}
                    />
                  </div>
                </div>

                {/* Vertical Checklist */}
                <div className="flex flex-col gap-2.5">
                  {effectiveActionSteps.map((step, idx) => {
                    const checked = Boolean(checkedSteps[idx]);
                    const timeChip =
                      step.time === 'now'
                        ? { label: 'Now', color: 'bg-[#fb923c]/25 text-[#ffedd5] border-[#fb923c]/45' }
                        : step.time === 'today'
                        ? { label: 'Today', color: 'bg-[#f472b6]/25 text-[#fce7f3] border-[#f472b6]/45' }
                        : {
                            label: 'This week',
                            color: 'bg-[#6366f1]/30 text-[#e0e7ff] border-[#818cf8]/45',
                          };

                    return (
                      <div
                        key={idx}
                        data-testid="later-step-card"
                        className={`rounded-2xl p-3.5 border transition-colors flex items-start gap-3 ${
                          checked
                            ? 'bg-emerald-500/15 border-emerald-300/40'
                            : 'bg-indigo-950/50 border-white/15'
                        }`}
                      >
                        <input
                          id={`later-step-check-${idx}`}
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                          }
                          aria-label={`Mark ${step.step} as done`}
                          className="mt-1 w-4 h-4 rounded accent-[#f472b6] cursor-pointer shrink-0"
                        />
                        <label htmlFor={`later-step-check-${idx}`} className="flex-1 space-y-1 cursor-pointer">
                          <span
                            className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border ${timeChip.color}`}
                          >
                            {timeChip.label}
                          </span>
                          <h4
                            className={`font-bold text-xs sm:text-sm leading-snug ${
                              checked ? 'line-through text-[#c4b5fd]' : 'text-[#f5f3ff]'
                            }`}
                          >
                            {step.step}
                          </h4>
                          <p className="text-xs text-[#c4b5fd] leading-relaxed">{step.detail}</p>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            <p className="text-[11px] text-[#c4b5fd] text-center pt-2 border-t border-white/15">
              These are everyday coping ideas, not medical, legal or professional advice.
            </p>
          </div>

          {effectiveNextStep && (
            <section
              aria-label="One small step for today"
              className="dusk-card rounded-3xl p-5 space-y-2 border-[#f472b6]/35"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#fbcfe8] text-sm font-semibold">
                  <span aria-hidden="true">✨</span>
                  <span>One small step for today</span>
                </div>
                <span
                  className={`text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    laterSource === 'ai'
                      ? 'bg-[#f472b6]/25 border-[#f472b6]/50 text-[#fce7f3]'
                      : 'bg-white/15 border-white/25 text-[#e9d5ff]'
                  }`}
                >
                  {laterSource === 'ai' ? 'AI' : 'Rules'}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[#f5f3ff]/95">{effectiveNextStep}</p>
            </section>
          )}
        </section>
      )}

      {/* 6. Follow-up Chat as Bottom Sheet sliding from "Want to adjust these?" handle */}
      <section
        aria-label="Adjust recommendations chat"
        className="dusk-card-deep rounded-t-3xl rounded-b-2xl border-t-2 border-[#f472b6]/50 overflow-hidden shadow-2xl"
      >
        {/* Slide-up Bottom Sheet Handle */}
        <button
          type="button"
          onClick={() => setSheetOpen((o) => !o)}
          aria-expanded={sheetOpen}
          className="w-full px-5 sm:px-6 pt-3 pb-3.5 text-left hover:bg-white/5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6]"
        >
          <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mb-3" aria-hidden="true" />
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="text-base sm:text-lg font-bold text-[#f5f3ff] flex items-center gap-2">
                <span>💬</span>
                <span>Want to adjust these?</span>
              </h3>
              <p className="text-xs text-[#c4b5fd]">
                Refine Right now and Next activities with quick requests or short notes.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                  chatMessages.length >= 6
                    ? 'bg-[#fb923c]/25 text-[#ffedd5] border-[#fb923c]/50'
                    : 'bg-white/10 text-[#e9d5ff] border-white/20'
                }`}
              >
                {chatMessages.length}/6 messages
              </span>
              <span className="text-xs text-[#c4b5fd]" aria-hidden="true">
                {sheetOpen ? '▾' : '▴'}
              </span>
            </div>
          </div>
        </button>

        {sheetOpen && (
          <div className="px-5 sm:px-6 pb-5 pt-2 space-y-4 border-t border-white/10 animate-dusk-in">
            {/* Quick-reply chips */}
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick adjustment chips">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={isChatLoading || chatMessages.length >= 6}
                  onClick={() => handleSendMessage(chip)}
                  className="text-xs font-medium px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-[#f472b6]/25 hover:text-[#fce7f3] hover:border-[#f472b6]/50 border border-white/20 text-[#f5f3ff] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Conversation Message List */}
            {chatMessages.length > 0 && (
              <div
                aria-live="polite"
                className="space-y-3 pt-2 border-t border-white/10 max-h-72 overflow-y-auto"
              >
                {chatMessages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl p-3 text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-gradient-to-r from-[#f472b6] to-[#fb923c] text-[#1e1b4b] font-medium rounded-br-xs'
                          : 'bg-white/10 text-[#f5f3ff] rounded-bl-xs border border-white/15'
                      }`}
                    >
                      {msg.role === 'assistant' && (
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[10px] font-bold text-[#fbcfe8] uppercase tracking-wider">
                            Mindora Coach
                          </span>
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-full border ${
                              msg.personalised_by === 'ai'
                                ? 'bg-[#f472b6]/25 border-[#f472b6]/45 text-[#fce7f3]'
                                : 'bg-white/15 border-white/20 text-[#e9d5ff]'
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
              <div aria-live="polite" className="flex items-center gap-2 text-xs text-[#c4b5fd] italic py-1">
                <span className="animate-spin motion-reduce:animate-none">🌙</span>
                <span>Adjusting your suggestions...</span>
              </div>
            )}

            {chatError && (
              <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-400/50 text-rose-100 text-xs">
                {chatError}
              </div>
            )}

            {chatMessages.length >= 6 ? (
              <p className="text-xs text-[#ffedd5] bg-[#fb923c]/20 p-2.5 rounded-xl border border-[#fb923c]/45 text-center">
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
                    placeholder="Type a request (e.g., 'no breathing', 'short')..."
                    className="w-full pl-4 pr-32 py-2.5 rounded-full bg-indigo-950/65 border border-white/25 text-sm text-[#f5f3ff] placeholder:text-[#c4b5fd]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] focus-visible:border-[#f472b6] disabled:opacity-50"
                  />
                  <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                    <span className="text-[10px] text-[#c4b5fd] pr-1 tabular-nums">{inputText.length}/300</span>
                    <button
                      type="submit"
                      disabled={!inputText.trim() || isChatLoading || chatMessages.length >= 6}
                      className="px-3 py-1 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] hover:brightness-105 disabled:opacity-40 text-[#1e1b4b] text-xs font-bold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5f3ff]"
                      aria-label="Send message"
                    >
                      Send
                    </button>
                  </div>
                </div>
              </form>
            )}

            <p className="text-[11px] text-[#c4b5fd] text-center pt-2 border-t border-white/10">
              This chat only adjusts your suggestions. It isn&apos;t therapy or an emergency service.
            </p>
          </div>
        )}
      </section>

      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="text-sm text-[#c4b5fd] hover:text-[#f5f3ff] underline transition-colors"
        >
          ← Back to check-in
        </button>

        <Link
          href="/dashboard"
          className="text-sm font-semibold text-[#fbcfe8] hover:text-[#f5f3ff] underline transition-colors"
        >
          View Dashboard →
        </Link>
      </div>
    </div>
  );
}
