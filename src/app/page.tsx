'use client';

import React, { useState, useEffect, useRef } from 'react';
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
const MAX_NOTE_LENGTH = 300;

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
  const [showOrbTip, setShowOrbTip] = useState<boolean>(false);

  // Flow states
  const [isSafetyTriggered, setIsSafetyTriggered] = useState<boolean>(false);
  const [recommendationData, setRecommendationData] = useState<StoredPlanState | null>(null);

  const noteRef = useRef<HTMLTextAreaElement | null>(null);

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

    // Restore active plan if returning from completing the "Right now" activity or bottom tab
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

  // Auto-grow textarea height as note expands
  useEffect(() => {
    const el = noteRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(88, Math.min(el.scrollHeight, 220))}px`;
  }, [note]);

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
    setIsSafetyTriggered(false);
    setRecommendationData(null);
    setSelectedMood(null);
    setNote('');
    setError(null);
  };

  // State 1: Safety Screen
  if (isSafetyTriggered) {
    return <SafetyScreen onBack={handleReset} />;
  }

  // State 2: Ordered Plan / Recommendations View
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
        initialNowDone={recommendationData.nowDone}
        onCancel={handleReset}
        onSafetyTrigger={() => {
          try {
            sessionStorage.removeItem(ACTIVE_PLAN_STORAGE_KEY);
          } catch {
            // ignore
          }
          setIsSafetyTriggered(true);
          setRecommendationData(null);
        }}
      />
    );
  }

  // Character ring calculations
  const charRatio = Math.min(1, note.length / MAX_NOTE_LENGTH);
  const ringRadius = 11;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - charRatio);

  // State 3: Check-in Form
  return (
    <div className="space-y-6 my-auto mindora-page-enter">
      {/* Header + Status Badge + Breathing Orb */}
      <div className="text-center space-y-3">
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-semibold border backdrop-blur-md ${
              statusMode === 'ai'
                ? 'bg-[#6ee7b7]/15 text-[#6ee7b7] border-[#6ee7b7]/40'
                : 'bg-white/[0.08] text-[#ecfdf5] border-white/20'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                statusMode === 'ai' ? 'bg-[#a3e635]' : 'bg-[#a7c4b8]'
              }`}
            />
            {statusMode === 'ai' ? 'AI personalisation: on' : 'Rules mode'}
          </span>
        </div>

        {/* Calming Breathing Orb */}
        <div className="flex flex-col items-center justify-center pt-1 pb-1">
          <button
            type="button"
            onClick={() => setShowOrbTip((prev) => !prev)}
            aria-expanded={showOrbTip}
            aria-label="Gentle breathing orb tip"
            className="group relative w-16 h-16 rounded-full bg-gradient-to-tr from-[#134e3a] via-[#1c6b50] to-[#6ee7b7]/50 border border-[#6ee7b7]/50 flex items-center justify-center mindora-orb-pulse focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b2a22]"
          >
            <span className="absolute inset-1.5 rounded-full border border-[#a3e635]/40" aria-hidden="true" />
            <svg
              className="w-7 h-7 text-[#ecfdf5] group-hover:text-[#a3e635] transition-colors"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4C8 8 6.5 11 6.5 14a5.5 5.5 0 0 0 11 0c0-3-1.5-6-5.5-10z" />
              <path strokeLinecap="round" d="M12 9.5v8.5" stroke="#a3e635" />
            </svg>
          </button>

          {showOrbTip ? (
            <p
              role="status"
              className="mt-2.5 px-4 py-1.5 rounded-full forest-glass text-xs font-semibold text-[#6ee7b7] border border-[#6ee7b7]/35"
            >
              Breathe in 4, out 6
            </p>
          ) : (
            <span className="mt-2 text-[11px] font-medium text-[#a7c4b8]">
              Tap orb for a quiet breath cue
            </span>
          )}
        </div>

        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#ecfdf5]">
          How are you feeling right now?
        </h1>
        <p className="text-[#a7c4b8] text-sm sm:text-base max-w-lg mx-auto">
          Take a single breath, notice how you feel, and let Mindora suggest 3 gentle, simple practices.
        </p>
      </div>

      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-5">
        {/* Mood Selector */}
        <div className="space-y-2.5">
          <label className="block text-sm font-semibold text-[#ecfdf5]">
            Select your mood <span className="text-[#a3e635]">*</span>
          </label>
          <MoodSelector selectedMood={selectedMood} onSelectMood={setSelectedMood} />
        </div>

        {/* Optional Auto-Expanding Note with Live Character Ring */}
        <div className="forest-glass p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="checkin-note" className="block text-sm font-semibold text-[#ecfdf5]">
              Add a brief thought{' '}
              <span className="text-xs font-normal text-[#a7c4b8]">(optional)</span>
            </label>

            <div className="flex items-center gap-2">
              <svg className="w-7 h-7 -rotate-90" viewBox="0 0 28 28" aria-hidden="true">
                <circle
                  cx="14"
                  cy="14"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.16)"
                  strokeWidth="3"
                />
                <circle
                  cx="14"
                  cy="14"
                  r={ringRadius}
                  fill="none"
                  stroke={note.length > 280 ? '#fbbf24' : '#a3e635'}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-150 motion-reduce:transition-none"
                />
              </svg>
              <span
                className={`text-xs font-semibold tabular-nums ${
                  note.length > 280 ? 'text-amber-300' : 'text-[#a7c4b8]'
                }`}
              >
                {note.length}/{MAX_NOTE_LENGTH}
              </span>
            </div>
          </div>

          <textarea
            ref={noteRef}
            id="checkin-note"
            name="checkin-note"
            autoComplete="off"
            data-lpignore="true"
            rows={3}
            maxLength={MAX_NOTE_LENGTH}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What feels heavy, tight, or on your mind? (e.g. deadline pressure, restless energy...)"
            className="w-full px-4 py-3 rounded-2xl border border-white/15 bg-[#071f19]/60 placeholder:text-[#a7c4b8]/75 text-[#ecfdf5] text-sm focus:outline-none focus:ring-2 focus:ring-[#a3e635] focus:border-transparent transition-all resize-none"
          />
        </div>

        {/* Privacy Disclosure Notice */}
        <div className="forest-glass p-4 text-xs text-[#a7c4b8] flex items-start gap-2.5 leading-relaxed">
          <span className="text-base leading-none mt-0.5" aria-hidden="true">
            🔒
          </span>
          <div>
            <strong className="text-[#ecfdf5]">Privacy &amp; Data:</strong> Your wellbeing history is stored locally on this
            device. When AI personalization is active, your selected mood and note may be sent to
            Google Gemini to explain recommendations, without your name or identifying information.
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-300/40 text-rose-100 text-sm text-center font-medium"
          >
            {error}
          </div>
        )}

        {/* Submit Button */}
        <button
          type="submit"
          disabled={!selectedMood || loading}
          className="w-full py-4 px-6 rounded-full bg-[#a3e635] hover:bg-[#bef264] disabled:bg-white/15 disabled:text-[#a7c4b8] text-[#0b2a22] font-extrabold text-base transition-all shadow-lg shadow-[#a3e635]/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b2a22] focus-visible:ring-[#a3e635] flex items-center justify-center gap-2 motion-reduce:transition-none"
        >
          {loading ? (
            <>
              <svg
                className="animate-spin motion-reduce:animate-none h-5 w-5 text-[#0b2a22]"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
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
