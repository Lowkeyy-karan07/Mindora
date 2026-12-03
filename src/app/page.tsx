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
import { emitDuskMoodGradient } from '@/components/DuskBackdrop';
import {
  DUSK_OPEN_PLAN_EVENT,
  DUSK_RESET_CHECKIN_EVENT,
  emitDuskPlanActive,
} from '@/components/DuskBottomNav';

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

  // Flow states
  const [isSafetyTriggered, setIsSafetyTriggered] = useState<boolean>(false);
  const [recommendationData, setRecommendationData] = useState<StoredPlanState | null>(null);

  useEffect(() => {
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

    // Restore active plan if returning from completing the "Right now" activity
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

  // Sync mood gradient & bottom nav pill state
  useEffect(() => {
    emitDuskMoodGradient(selectedMood);
  }, [selectedMood]);

  useEffect(() => {
    emitDuskPlanActive(Boolean(recommendationData));
  }, [recommendationData]);

  // Listen to Dusk bottom nav events on home page
  useEffect(() => {
    const onReset = () => {
      setSelectedMood(null);
      setNote('');
      setError(null);
      setIsSafetyTriggered(false);
      setRecommendationData(null);
    };
    const onOpenPlan = () => {
      try {
        const raw = sessionStorage.getItem(ACTIVE_PLAN_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredPlanState;
          if (parsed && parsed.checkinId && (parsed.plan || parsed.recommendations)) {
            setIsSafetyTriggered(false);
            setRecommendationData(parsed);
          }
        }
      } catch {
        // Ignore storage errors
      }
    };

    window.addEventListener(DUSK_RESET_CHECKIN_EVENT, onReset);
    window.addEventListener(DUSK_OPEN_PLAN_EVENT, onOpenPlan);
    return () => {
      window.removeEventListener(DUSK_RESET_CHECKIN_EVENT, onReset);
      window.removeEventListener(DUSK_OPEN_PLAN_EVENT, onOpenPlan);
    };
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
    <div className="my-auto py-3 sm:py-6 space-y-6 animate-dusk-in">
      {/* Evening Header + Mode Pill */}
      <div className="text-center space-y-3">
        <div className="flex items-center justify-center">
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full border backdrop-blur-md ${
              statusMode === 'ai'
                ? 'bg-[#f472b6]/20 border-[#f472b6]/50 text-[#fbcfe8]'
                : 'bg-white/10 border-white/25 text-[#c4b5fd]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`w-1.5 h-1.5 rounded-full ${
                statusMode === 'ai' ? 'bg-[#f472b6]' : 'bg-[#c4b5fd]'
              }`}
            />
            {statusMode === 'ai' ? 'AI personalisation: on' : 'Rules mode'}
          </span>
        </div>

        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#f5f3ff]">
          How are you feeling right now?
        </h1>
        <p className="text-[#c4b5fd] text-sm sm:text-base max-w-md mx-auto leading-relaxed">
          Settle into the evening, pick the sky that fits this moment, and receive three gentle practices.
        </p>
      </div>

      {/* Main Dusk Glass Check-in Panel */}
      <form onSubmit={handleSubmit} className="dusk-card rounded-3xl p-4 sm:p-6 space-y-5">
        <div className="space-y-2.5">
          <label className="text-xs font-semibold uppercase tracking-wider text-[#c4b5fd] block px-1">
            Choose your evening sky
          </label>
          <MoodSelector selectedMood={selectedMood} onSelectMood={setSelectedMood} />
        </div>

        {/* Search-like Pill Note Field with Animated Send Arrow */}
        <div className="space-y-2">
          <label htmlFor="checkin-note" className="text-sm font-semibold text-[#f5f3ff] block px-1">
            Add a brief note <span className="text-[#c4b5fd] font-normal">(optional)</span>
          </label>

          <div className="relative flex items-center gap-2 rounded-full bg-indigo-950/60 border border-white/20 focus-within:border-[#f472b6] focus-within:ring-2 focus-within:ring-[#f472b6]/40 pl-3.5 pr-1.5 py-1.5 shadow-inner transition-all">
            <svg
              className="w-4 h-4 text-[#c4b5fd] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="m20 20-3.5-3.5" />
            </svg>

            <input
              id="checkin-note"
              name="checkin-note"
              type="text"
              autoComplete="off"
              data-lpignore="true"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="What feels heavy, tight, or on your mind? (e.g. deadline pressure...)"
              className="flex-1 min-w-0 bg-transparent text-sm text-[#f5f3ff] placeholder:text-[#c4b5fd]/75 focus:outline-none py-1.5"
            />

            <span className="text-[11px] font-medium text-[#c4b5fd] tabular-nums shrink-0 pr-1">
              {note.length}/300
            </span>

            <button
              type="submit"
              disabled={!selectedMood || loading}
              aria-label="Send check-in note"
              className="w-9 h-9 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] text-[#1e1b4b] disabled:opacity-35 flex items-center justify-center shrink-0 shadow-md transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5f3ff]"
            >
              <svg
                className={`w-4 h-4 ${selectedMood && !loading ? 'animate-dusk-nudge' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>

        {/* Privacy Disclosure Notice */}
        <div className="p-3.5 rounded-2xl bg-indigo-950/55 border border-white/15 text-xs text-[#e9d5ff] flex items-start gap-2.5 leading-relaxed">
          <span className="text-base leading-none mt-0.5" aria-hidden="true">
            🔒
          </span>
          <div>
            <strong className="text-[#f5f3ff]">Privacy &amp; Data:</strong> Your wellbeing history is stored locally on this
            device. When AI personalization is active, your selected mood and note may be sent to
            Google Gemini to explain recommendations, without your name or identifying information.
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-2xl bg-rose-950/70 border border-rose-400/50 text-rose-100 text-sm text-center">
            {error}
          </div>
        )}

        {/* Primary Submit Button */}
        <button
          type="submit"
          disabled={!selectedMood || loading}
          className="w-full py-3.5 px-6 rounded-full bg-gradient-to-r from-[#f472b6] via-[#f472b6] to-[#fb923c] hover:brightness-105 disabled:opacity-45 text-[#1e1b4b] font-bold text-base transition-all shadow-lg shadow-pink-950/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1e1b4b] focus-visible:ring-[#f472b6] flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
        >
          {loading ? (
            <>
              <svg
                className="animate-spin motion-reduce:animate-none h-5 w-5 text-[#1e1b4b]"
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
