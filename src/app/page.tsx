'use client';

import React, { useState, useEffect } from 'react';
import {
  Mood,
  Need,
  Recommendation,
  Situation,
  Understanding,
  WellbeingPlan,
} from '@/types';
import { MoodSelector } from '@/components/MoodSelector';
import { SafetyScreen } from '@/components/SafetyScreen';
import { RecommendationsView } from '@/components/RecommendationsView';

const ACTIVE_PLAN_STORAGE_KEY = 'mindora_active_plan';

interface StoredPlanState {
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
  mode?: 'ai' | 'rules';
  hasNote?: boolean;
  nowDone?: boolean;
}

export default function HomePage() {
  const [selectedMood, setSelectedMood] = useState<Mood | null>(null);
  const [note, setNote] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMode, setStatusMode] = useState<'ai' | 'rules'>('rules');

  // Time-of-day greeting & late-night state (computed client-side to avoid SSR mismatch)
  const [greeting, setGreeting] = useState<string>('Good evening');
  const [dateLabel, setDateLabel] = useState<string>('');
  const [isLateNight, setIsLateNight] = useState<boolean>(false);

  // Flow states
  const [isSafetyTriggered, setIsSafetyTriggered] = useState<boolean>(false);
  const [recommendationData, setRecommendationData] = useState<StoredPlanState | null>(null);

  useEffect(() => {
    const now = new Date();
    const hour = now.getHours();
    if (hour >= 22 || hour < 5) {
      setGreeting('Good night');
      setIsLateNight(true);
    } else if (hour < 12) {
      setGreeting('Good morning');
      setIsLateNight(false);
    } else if (hour < 17) {
      setGreeting('Good afternoon');
      setIsLateNight(false);
    } else {
      setGreeting('Good evening');
      setIsLateNight(false);
    }

    setDateLabel(
      now.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      })
    );

    fetch('/api/status')
      .then((r) => r.json())
      .then((d) => {
        if (d?.mode === 'ai' || d?.mode === 'rules') {
          setStatusMode(d.mode);
        }
      })
      .catch(() => {
        setStatusMode('rules');
      });

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'plan') {
        const raw = sessionStorage.getItem(ACTIVE_PLAN_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredPlanState;
          if (parsed && parsed.checkinId && parsed.plan) {
            if (params.get('doneNow') === '1') {
              parsed.nowDone = true;
            }
            setRecommendationData(parsed);
          }
        }
        window.history.replaceState({}, '', '/');
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMood) {
      setError('Please select how you are feeling.');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood: selectedMood,
          note: note.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Check-in failed');
      }

      const data = await res.json();

      if (data.safety) {
        try {
          sessionStorage.removeItem(ACTIVE_PLAN_STORAGE_KEY);
        } catch {
          // ignore
        }
        setIsSafetyTriggered(true);
        setRecommendationData(null);
      } else if (data.checkinId && (data.plan || data.recommendations)) {
        const nextState: StoredPlanState = {
          checkinId: data.checkinId,
          plan: data.plan,
          recommendations: data.recommendations || [],
          acknowledgement: data.plan?.acknowledgement || data.acknowledgement,
          next_step: data.plan?.later?.next_step || data.next_step,
          need: data.need || data.plan?.understanding?.need || data.understanding?.need,
          understanding: data.plan?.understanding || data.understanding,
          situation: data.plan?.situation || data.situation,
          situation_by: data.plan?.situation_by || data.situation_by,
          constraintsRelaxed: Boolean(data.constraints_relaxed),
          mode: data.mode,
          hasNote: data.has_note ?? Boolean(note && note.trim().length > 0),
          nowDone: false,
        };
        try {
          sessionStorage.setItem(ACTIVE_PLAN_STORAGE_KEY, JSON.stringify(nextState));
        } catch {
          // ignore
        }
        setRecommendationData(nextState);
        setIsSafetyTriggered(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    try {
      sessionStorage.removeItem(ACTIVE_PLAN_STORAGE_KEY);
    } catch {
      // ignore
    }
    setSelectedMood(null);
    setNote('');
    setError(null);
    setIsSafetyTriggered(false);
    setRecommendationData(null);
  };

  if (isSafetyTriggered) {
    return <SafetyScreen onBack={handleReset} />;
  }

  if (recommendationData) {
    return (
      <RecommendationsView
        checkinId={recommendationData.checkinId}
        plan={recommendationData.plan}
        recommendations={recommendationData.recommendations}
        acknowledgement={recommendationData.acknowledgement}
        next_step={recommendationData.next_step}
        need={recommendationData.need}
        understanding={recommendationData.understanding}
        situation={recommendationData.situation}
        situation_by={recommendationData.situation_by}
        constraintsRelaxed={recommendationData.constraintsRelaxed}
        hasNote={recommendationData.hasNote}
        initialNowDone={Boolean(recommendationData.nowDone)}
        onCancel={handleReset}
        onSafetyTrigger={() => {
          try {
            sessionStorage.removeItem(ACTIVE_PLAN_STORAGE_KEY);
          } catch {
            // ignore
          }
          setRecommendationData(null);
          setIsSafetyTriggered(true);
        }}
      />
    );
  }

  return (
    <div className={`my-auto py-4 sm:py-8 space-y-7 animate-night-in ${isLateNight ? 'night-late-dim' : ''}`}>
      {/* Greeting, Date & Mode Badge */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-medium text-[#9aa6d1]">
            <span className="text-[#fde68a] font-semibold">{greeting}</span>
            {dateLabel && <span> • {dateLabel}</span>}
          </div>

          <span
            className={`text-xs font-semibold px-3 py-1 rounded-full border ${
              statusMode === 'ai'
                ? 'bg-[#7aa2ff]/15 border-[#7aa2ff]/50 text-[#e8ecff]'
                : 'bg-[#151c36] border-[#2a3560] text-[#9aa6d1]'
            }`}
          >
            {statusMode === 'ai' ? 'AI personalisation: on' : 'Rules mode'}
          </span>
        </div>

        {isLateNight && (
          <div
            role="status"
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#151c36] border border-[#fde68a]/35 text-xs text-[#fde68a]"
          >
            <span aria-hidden="true">🌙</span>
            <span>It&apos;s late, rest comes first</span>
          </div>
        )}

        <div className="space-y-2 pt-1">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#e8ecff]">
            How are you feeling right now?
          </h1>
          <p className="text-[#9aa6d1] text-base leading-relaxed max-w-xl">
            Take a quiet breath, pick the mood that fits this moment, and Mindora will offer three gentle steps.
          </p>
        </div>
      </div>

      {/* Low-glare Night Card Check-in Form */}
      <form onSubmit={handleSubmit} className="night-card rounded-3xl p-5 sm:p-7 space-y-6">
        <div className="space-y-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#9aa6d1] block">
            Current state
          </span>
          <MoodSelector selectedMood={selectedMood} onSelectMood={setSelectedMood} />
        </div>

        {/* Starfield-backed Note Input + Live Counter */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-sm">
            <label htmlFor="checkin-note" className="font-semibold text-[#e8ecff]">
              Add a brief note <span className="text-[#9aa6d1] font-normal">(optional)</span>
            </label>
            <span className="text-xs text-[#9aa6d1] tabular-nums">{note.length}/300</span>
          </div>

          <div className="rounded-2xl bg-[#0b1020]/95 night-starfield border border-[#2a3560] focus-within:border-[#7aa2ff] focus-within:ring-2 focus-within:ring-[#7aa2ff]/35 transition-all p-1">
            <textarea
              id="checkin-note"
              name="checkin-note"
              autoComplete="off"
              data-lpignore="true"
              rows={3}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What feels heavy, tight, or on your mind? (e.g. deadline pressure, restless energy...)"
              className="w-full px-3.5 py-2.5 bg-transparent placeholder:text-[#9aa6d1]/75 text-[#e8ecff] text-sm sm:text-base focus:outline-none resize-none"
            />
          </div>
        </div>

        {/* Privacy Disclosure Notice */}
        <div className="p-4 rounded-2xl bg-[#0b1020]/70 border border-[#2a3560] text-xs text-[#9aa6d1] flex items-start gap-2.5 leading-relaxed">
          <span className="text-base leading-none mt-0.5" aria-hidden="true">
            🔒
          </span>
          <div>
            <strong className="text-[#e8ecff]">Privacy &amp; Data:</strong> Your wellbeing history is stored locally on this
            device. When AI personalization is active, your selected mood and note may be sent to
            Google Gemini to explain recommendations, without your name or identifying information.
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-rose-950/60 border border-rose-400/50 text-rose-100 text-sm text-center">
            {error}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={!selectedMood || loading}
          className="w-full py-4 px-6 rounded-full bg-[#7aa2ff] hover:bg-[#93b4ff] disabled:bg-[#2a3560] disabled:text-[#9aa6d1] text-[#0b1020] font-bold text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#151c36] focus-visible:ring-[#fde68a] flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <svg
                className="animate-spin motion-reduce:animate-none h-5 w-5"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                />
              </svg>
              <span>Finding matching activities...</span>
            </>
          ) : (
            <span>Get suggestions →</span>
          )}
        </button>
      </form>
    </div>
  );
}
