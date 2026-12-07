'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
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
import { RemindersBanner } from '@/components/RemindersBanner';
import { HumanSupportCard } from '@/components/HumanSupportCard';
import { FernSprig, AcornMark } from '@/components/BotanicalMarks';

const ACTIVE_PLAN_STORAGE_KEY = 'mindora_active_plan';
const MAX_NOTE_LENGTH = 1200;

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
  const [showContextOptions, setShowContextOptions] = useState<boolean>(false);
  const [manualConcernTitle, setManualConcernTitle] = useState<string>('');
  const [manualConcerns, setManualConcerns] = useState<
    Array<{ title: string; priority_override: 'high' | 'medium' | 'low' }>
  >([]);
  const [maxMinutesOpt, setMaxMinutesOpt] = useState<number | undefined>(undefined);
  const [discreetOnly, setDiscreetOnly] = useState<boolean>(false);
  const [isNighttimeOpt, setIsNighttimeOpt] = useState<boolean>(false);
  const [excludeBreathingOpt, setExcludeBreathingOpt] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMode, setStatusMode] = useState<'ai' | 'rules'>('rules');
  const [showOrbTip, setShowOrbTip] = useState<boolean>(false);
  const [inSleepWindow, setInSleepWindow] = useState<boolean>(false);
  const [parkedCount, setParkedCount] = useState<number>(0);

  // Flow states
  const [isSafetyTriggered, setIsSafetyTriggered] = useState<boolean>(false);
  const [recommendationData, setRecommendationData] = useState<StoredPlanState | null>(null);
  const [sessionBootstrapped, setSessionBootstrapped] = useState<boolean>(false);

  const noteRef = useRef<HTMLTextAreaElement | null>(null);
  const sessionInitPromiseRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const initPromise = fetch('/api/status')
      .then((r) => r.json())
      .then((d) => {
        if (d?.mode === 'ai' || d?.mode === 'rules') {
          setStatusMode(d.mode);
        }
      })
      .catch(() => {
        setStatusMode('rules');
      })
      .finally(() => {
        setSessionBootstrapped(true);
      });

    sessionInitPromiseRef.current = initPromise;

    initPromise.then(() =>
      fetch('/api/night-mode')
        .then((r) => r.json())
        .then((d) => {
          if (typeof d?.in_sleep_window === 'boolean') {
            setInSleepWindow(d.in_sleep_window);
          }
          if (typeof d?.parked_count === 'number') {
            setParkedCount(d.parked_count);
          }
        })
        .catch(() => {})
    );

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

      if (sessionInitPromiseRef.current) {
        await sessionInitPromiseRef.current;
      }

      const pendingManual = [
        ...manualConcerns,
        ...(manualConcernTitle.trim()
          ? [{ title: manualConcernTitle.trim(), priority_override: 'high' as const }]
          : []),
      ];
      const activeConstraints =
        maxMinutesOpt || discreetOnly || isNighttimeOpt || excludeBreathingOpt
          ? {
              ...(maxMinutesOpt ? { maxMinutes: maxMinutesOpt } : {}),
              ...(discreetOnly ? { discreetOnly: true } : {}),
              ...(isNighttimeOpt ? { isNighttime: true } : {}),
              ...(excludeBreathingOpt ? { excludeTypes: ['breathing' as const] } : {}),
            }
          : undefined;

      const res = await fetch('/api/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mood: selectedMood,
          note: note.trim() || undefined,
          ...(pendingManual.length > 0 ? { manual_concerns: pendingManual } : {}),
          ...(activeConstraints ? { constraints: activeConstraints } : {}),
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

  // State 3: Check-in Form
  return (
    <div className="space-y-6 my-auto mindora-page-enter">
      {/* Header + Status Badge + Tree-Ring Breath Seal */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[4px] text-xs font-semibold border ${
                statusMode === 'ai'
                  ? 'bg-[#2a3a2f] text-[#8aa66b] border-[#8aa66b]/45'
                  : 'bg-[#26352b] text-[#efe8d6] border-[rgba(239,232,214,0.22)]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  statusMode === 'ai' ? 'bg-[#8aa66b]' : 'bg-[#b9bfa9]'
                }`}
              />
              {statusMode === 'ai' ? 'AI personalisation: on' : 'Rules mode'}
            </span>
            <span className="text-xs text-[#b9bfa9]">
              Discover what works for you · Prepare · Support · Learn
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOrbTip((prev) => !prev)}
              aria-expanded={showOrbTip}
              aria-label="Gentle breathing orb tip"
              className="group relative w-11 h-11 rounded-full bg-[#26352b] border-[1.5px] border-[#6b8f4e]/60 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1f2a22] cursor-pointer"
            >
              <span className="absolute inset-1.5 rounded-full border border-[#8aa66b]/40" aria-hidden="true" />
              <FernSprig className="w-6 h-6 text-[#8aa66b] group-hover:text-[#c9a227] transition-colors" />
            </button>
            {showOrbTip && (
              <p
                role="status"
                className="px-2.5 py-1 rounded-[5px] bg-[#2a3a2f] border border-[#8aa66b]/45 text-xs font-semibold text-[#efe8d6]"
              >
                Breathe in 4, out 6
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#efe8d6] text-left">
            How are you feeling right now?
          </h1>
          <p className="text-[#b9bfa9] text-base max-w-2xl text-left">
            Help Me Now — take a single breath, notice how you feel, and let Mindora suggest 3 gentle, simple practices.
          </p>
        </div>
      </div>

      {/* Due & upcoming reminders (in-app persisted schedules) */}
      {sessionBootstrapped && <RemindersBanner />}

      <form onSubmit={handleSubmit} autoComplete="off" className="space-y-5">
        {/* Mood Selector */}
        <div className="space-y-2.5">
          <label className="block text-sm font-semibold text-[#efe8d6]">
            Select your mood <span className="text-[#c9a227]">*</span>
          </label>
          <MoodSelector selectedMood={selectedMood} onSelectMood={setSelectedMood} />
        </div>

        {/* Cream Paper Note Field with Plain Character Count */}
        <div className="earthy-paper-card p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="checkin-note" className="block text-sm font-bold text-[#2b2a22]">
              Add a brief thought{' '}
              <span className="text-xs font-normal text-[#5a4632]">(optional)</span>
            </label>

            <span
              className={`text-xs font-semibold tabular-nums ${
                note.length > 900 ? 'text-[#964f29]' : 'text-[#5a4632]'
              }`}
            >
              {note.length}/{MAX_NOTE_LENGTH}
            </span>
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
            placeholder="What feels heavy, tight, or on your mind? (e.g. exam tomorrow, poor sleep, friend conflict...)"
            className="w-full px-3.5 py-2.5 earthy-paper-input text-base resize-none"
          />

          {/* Optional Multi-Concern & Constraint Controls (collapsed by default) */}
          <div className="pt-1 border-t border-[#5a4632]/20">
            <button
              type="button"
              onClick={() => setShowContextOptions((prev) => !prev)}
              aria-expanded={showContextOptions}
              className="text-xs font-bold text-[#5a4632] hover:text-[#2b2a22] underline flex items-center gap-1.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
            >
              <span>{showContextOptions ? '▾' : '▸'}</span>
              <span>Optional: add specific concern, time cap, or quiet mode</span>
            </button>

            {showContextOptions && (
              <div className="mt-3 space-y-3 bg-[#e6dcc4] border border-[#5a4632]/25 rounded-[6px] p-3.5 text-xs text-[#2b2a22]">
                <div className="space-y-1.5">
                  <label htmlFor="manual-concern-input" className="block font-bold text-[#2b2a22]">
                    Add a concern explicitly (optional)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="manual-concern-input"
                      type="text"
                      autoComplete="off"
                      maxLength={100}
                      value={manualConcernTitle}
                      onChange={(e) => setManualConcernTitle(e.target.value)}
                      placeholder="e.g., Nervous about interview"
                      className="flex-1 px-3 py-2 rounded-[5px] border border-[#5a4632]/35 bg-[#f1ead8] text-[#2b2a22] placeholder:text-[#5a4632]/75 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
                    />
                    <button
                      type="button"
                      disabled={!manualConcernTitle.trim() || manualConcerns.length >= 4}
                      onClick={() => {
                        if (!manualConcernTitle.trim()) return;
                        setManualConcerns((prev) => [
                          ...prev,
                          { title: manualConcernTitle.trim(), priority_override: 'high' },
                        ]);
                        setManualConcernTitle('');
                      }}
                      className="px-3 py-2 rounded-[5px] bg-[#5a4632] text-[#efe8d6] font-bold disabled:opacity-40"
                    >
                      + Add
                    </button>
                  </div>
                  {manualConcerns.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {manualConcerns.map((mc, i) => (
                        <span
                          key={i}
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[4px] bg-[#f1ead8] border border-[#5a4632]/35 text-[#2b2a22]"
                        >
                          <span>{mc.title}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${mc.title}`}
                            onClick={() =>
                              setManualConcerns((prev) => prev.filter((_, idx) => idx !== i))
                            }
                            className="text-[#964f29] font-bold"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-[#5a4632]">Time cap:</span>
                  {[undefined, 2, 5, 10].map((mins) => (
                    <button
                      key={mins ?? 'any'}
                      type="button"
                      onClick={() => setMaxMinutesOpt(mins)}
                      className={`px-2.5 py-1 rounded-[4px] border font-semibold ${
                        maxMinutesOpt === mins
                          ? 'bg-[#964f29] text-[#efe8d6] border-[#6e371a]'
                          : 'bg-[#f1ead8] text-[#2b2a22] border-[#5a4632]/30'
                      }`}
                    >
                      {mins ? `≤ ${mins}m` : 'Any'}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-pressed={discreetOnly}
                    onClick={() => setDiscreetOnly((v) => !v)}
                    className={`px-2.5 py-1 rounded-[4px] border font-semibold ${
                      discreetOnly
                        ? 'bg-[#5a4632] text-[#efe8d6] border-[#2b2a22]'
                        : 'bg-[#f1ead8] text-[#2b2a22] border-[#5a4632]/30'
                    }`}
                  >
                    Quiet / discreet setting
                  </button>
                  <button
                    type="button"
                    aria-pressed={isNighttimeOpt}
                    onClick={() => setIsNighttimeOpt((v) => !v)}
                    className={`px-2.5 py-1 rounded-[4px] border font-semibold ${
                      isNighttimeOpt
                        ? 'bg-[#5a4632] text-[#efe8d6] border-[#2b2a22]'
                        : 'bg-[#f1ead8] text-[#2b2a22] border-[#5a4632]/30'
                    }`}
                  >
                    Late night (rest first)
                  </button>
                  <button
                    type="button"
                    aria-pressed={excludeBreathingOpt}
                    onClick={() => setExcludeBreathingOpt((v) => !v)}
                    className={`px-2.5 py-1 rounded-[4px] border font-semibold ${
                      excludeBreathingOpt
                        ? 'bg-[#964f29] text-[#efe8d6] border-[#6e371a]'
                        : 'bg-[#f1ead8] text-[#2b2a22] border-[#5a4632]/30'
                    }`}
                  >
                    No breathing exercises
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Privacy Disclosure Notice */}
        <div className="forest-glass p-4 text-xs text-[#b9bfa9] flex items-start gap-2.5 leading-relaxed">
          <AcornMark className="w-4 h-4 text-[#8aa66b] shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#efe8d6]">Privacy &amp; Data:</strong> Your wellbeing history is stored locally on this
            device and scoped to your browser session cookie. When AI personalization is active, your selected mood and note
            (with common emails and phone numbers scrubbed) may be sent to Google Gemini without your name or identifying metadata.
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-3.5 rounded-[6px] bg-[#964f29]/30 border border-[#b5653a] text-[#efe8d6] text-sm font-medium"
          >
            {error}
          </div>
        )}

        {/* Primary Clay Submit Button */}
        <button
          type="submit"
          disabled={!selectedMood || loading}
          className="w-full py-3.5 px-6 earthy-btn-primary disabled:opacity-45 font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? (
            <span>Finding matching activities...</span>
          ) : (
            <span>Get suggestions →</span>
          )}
        </button>
      </form>

      {inSleepWindow && (
        <div className="mindora-night-dim p-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#efe8d6]">
          <span>It is within your configured sleep hours. Want a quieter low-stimulation flow?</span>
          <Link
            href="/night-mode"
            className="earthy-btn-secondary px-3.5 py-1.5 font-semibold"
          >
            Enter Night Mode →
          </Link>
        </div>
      )}

      {/* Core Companion Pathways: Prepare · Support · Learn */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-left text-xs">
        <Link
          href="/prepare-me"
          className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.2)] hover:border-[#b5653a] rounded-[8px] p-3.5 transition-colors space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
        >
          <div className="font-bold text-[#efe8d6]">Prepare Me</div>
          <div className="text-xs text-[#b9bfa9]">Before: rehearse &amp; card</div>
        </Link>
        <Link
          href="/thought-clarity"
          className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.2)] hover:border-[#b5653a] rounded-[8px] p-3.5 transition-colors space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
        >
          <div className="font-bold text-[#efe8d6]">Thought Clarity</div>
          <div className="text-xs text-[#b9bfa9]">Organize or Just Listen</div>
        </Link>
        <Link
          href="/night-mode"
          className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.2)] hover:border-[#b5653a] rounded-[8px] p-3.5 transition-colors space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
        >
          <div className="font-bold text-[#efe8d6]">Night Mode</div>
          <div className="text-xs text-[#b9bfa9]">
            {parkedCount > 0 ? `Morning Brief (${parkedCount})` : 'Park worries calmly'}
          </div>
        </Link>
        <Link
          href="/playbook"
          className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.2)] hover:border-[#b5653a] rounded-[8px] p-3.5 transition-colors space-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
        >
          <div className="font-bold text-[#efe8d6]">Coping Playbook</div>
          <div className="text-xs text-[#b9bfa9]">After: what works for you</div>
        </Link>
      </div>

      {/* Just Listen & Morning Brief plain-text quick access */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-[#b9bfa9]">
        <Link
          href="/thought-clarity?mode=just_listen"
          className="underline hover:text-[#efe8d6] font-semibold"
        >
          Prefer someone to Just Listen? →
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/morning-brief" className="underline hover:text-[#efe8d6] font-semibold">
          Morning Brief{parkedCount > 0 ? ` (${parkedCount})` : ''} →
        </Link>
      </div>

      {/* Accessible Human & Professional Support Resources */}
      <HumanSupportCard />
    </div>
  );
}
