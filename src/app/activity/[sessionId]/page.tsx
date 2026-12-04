'use client';

import React, { useEffect, useState, use, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Activity, ExerciseCustomization, Rating, Session } from '@/types';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

function resolveCustomizationFromContext(act: Activity): ExerciseCustomization | undefined {
  if (typeof window === 'undefined') return undefined;
  let candidate: ExerciseCustomization | undefined;

  try {
    const params = new URLSearchParams(window.location.search);
    const encoded = params.get('custom');
    if (encoded) {
      candidate = JSON.parse(decodeURIComponent(encoded)) as ExerciseCustomization;
    }
  } catch {
    // Ignore malformed query param
  }

  if (!candidate) {
    try {
      const raw = sessionStorage.getItem('mindora_active_plan');
      if (raw) {
        const parsed = JSON.parse(raw);
        const plan = parsed?.plan;
        if (plan?.now?.activity?.id === act.id && plan.now.customization) {
          candidate = plan.now.customization;
        } else if (Array.isArray(plan?.next)) {
          const match = plan.next.find((n: { activity?: { id?: string } }) => n.activity?.id === act.id);
          if (match?.customization) {
            candidate = match.customization;
          }
        }
      }
    } catch {
      // Ignore storage error
    }
  }

  if (!candidate) return undefined;

  // Enforce safe catalog duration bounds
  const [minDur, maxDur] = act.customization_params?.duration_range || [
    1,
    Math.max(5, act.duration_minutes + 3),
  ];
  const clampedDuration =
    typeof candidate.duration_minutes === 'number'
      ? Math.max(minDur, Math.min(maxDur, Math.round(candidate.duration_minutes)))
      : act.duration_minutes;

  return {
    ...candidate,
    duration_minutes: clampedDuration,
  };
}

export default function ActivityPlayerPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const sessionId = resolvedParams.sessionId;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [customization, setCustomization] = useState<ExerciseCustomization | undefined>(undefined);

  // Flow states
  const [isCompleted, setIsCompleted] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [selectedRating, setSelectedRating] = useState<Rating | null>(null);
  const [showStopConfirm, setShowStopConfirm] = useState(false);

  // Optional Phase 3 extended feedback fields (never required)
  const [showOptionalFeedback, setShowOptionalFeedback] = useState(false);
  const [distressBefore, setDistressBefore] = useState<string>('');
  const [distressAfter, setDistressAfter] = useState<string>('');
  const [uncomfortable, setUncomfortable] = useState<boolean>(false);
  const [helpedConcern, setHelpedConcern] = useState<string>('');
  const [scheduleFollowup, setScheduleFollowup] = useState<boolean>(false);

  // Fetch session & activity details
  useEffect(() => {
    async function loadSession() {
      try {
        setLoading(true);
        const res = await fetch(`/api/session?id=${sessionId}`);
        if (!res.ok) {
          throw new Error('Could not find session');
        }
        const data = await res.json();
        setSession(data.session);
        setActivity(data.activity);
        if (data.activity) {
          setCustomization(resolveCustomizationFromContext(data.activity));
        }
        if (data.session?.completed) {
          setIsCompleted(true);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load activity');
      } finally {
        setLoading(false);
      }
    }

    if (sessionId) {
      loadSession();
    }
  }, [sessionId]);

  // Mark session complete in API
  const handleCompleteActivity = async () => {
    try {
      await fetch('/api/session/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
    } catch {
      // Continue even if network glitch, so user can provide feedback
    }
    setIsCompleted(true);
  };

  // Submit feedback rating
  const handleFeedback = async (rating: Rating) => {
    try {
      setSelectedRating(rating);
      setSubmittingFeedback(true);

      const beforeNum = distressBefore !== '' ? Number(distressBefore) : null;
      const afterNum = distressAfter !== '' ? Number(distressAfter) : null;

      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          rating,
          distressBefore: beforeNum !== null && !Number.isNaN(beforeNum) ? beforeNum : null,
          distressAfter: afterNum !== null && !Number.isNaN(afterNum) ? afterNum : null,
          uncomfortable,
          helpedConcern: helpedConcern.trim() || null,
          ...(scheduleFollowup ? { scheduleFollowup: true } : {}),
        }),
      });

      const params =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const stage = params?.get('stage');

      if (stage === 'now') {
        try {
          const raw = sessionStorage.getItem('mindora_active_plan');
          if (raw) {
            const parsed = JSON.parse(raw);
            parsed.nowDone = true;
            sessionStorage.setItem('mindora_active_plan', JSON.stringify(parsed));
          }
        } catch {
          // Ignore storage errors
        }
        router.push('/?view=plan&doneNow=1');
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save feedback');
      setSubmittingFeedback(false);
      setSelectedRating(null);
    }
  };

  // Stop activity handler
  const handleStop = async (markUncomfortable: boolean = false) => {
    if (markUncomfortable) {
      try {
        await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            rating: 'no',
            uncomfortable: true,
            stoppedEarly: true,
          }),
        });
      } catch {
        // Ignore network errors when leaving
      }
    }
    const params =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    if (params?.get('stage') === 'now') {
      router.push('/?view=plan');
    } else {
      router.push('/dashboard');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-9 h-9 border-3 border-[#6ee7b7] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#a7c4b8] font-medium">Preparing your quiet space...</p>
      </div>
    );
  }

  if (error || !activity || !session) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 forest-glass text-center space-y-4">
        <h2 className="text-xl font-extrabold text-[#ecfdf5]">Activity Not Found</h2>
        <p className="text-sm text-[#a7c4b8]">{error || 'Session could not be located.'}</p>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 bg-[#a3e635] text-[#0b2a22] rounded-full text-sm font-bold hover:bg-[#bef264]"
        >
          Return to Check-in
        </Link>
      </div>
    );
  }

  // SCREEN 4: Feedback Screen
  if (isCompleted) {
    return (
      <div className="max-w-lg mx-auto my-auto p-6 sm:p-8 forest-glass-strong shadow-2xl text-center space-y-6 mindora-page-enter">
        <div className="w-14 h-14 rounded-2xl bg-[#6ee7b7]/20 border border-[#6ee7b7]/40 text-[#a3e635] mx-auto flex items-center justify-center">
          <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4C8 8 6.5 11 6.5 14a5.5 5.5 0 0 0 11 0c0-3-1.5-6-5.5-10z" />
            <path strokeLinecap="round" d="M12 9.5v8.5" stroke="#6ee7b7" />
          </svg>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ecfdf5]">
            Activity Finished
          </h2>
          <p className="text-[#a7c4b8] text-sm sm:text-base">
            Take a moment to notice how your body feels right now.
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-[24px] bg-[#071f19]/55 border border-white/15 space-y-4">
          <p className="font-bold text-[#ecfdf5] text-base">
            Was this activity helpful?
          </p>

          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('yes')}
              className={`p-4 rounded-[22px] border border-[#a3e635]/45 bg-[#a3e635]/15 hover:bg-[#a3e635]/25 text-[#ecfdf5] font-bold text-sm sm:text-base transition-all motion-safe:hover:-translate-y-1 motion-safe:active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] flex flex-col items-center gap-1.5 disabled:opacity-60 ${
                selectedRating === 'yes' ? 'ring-2 ring-[#a3e635] mindora-bounce-once' : ''
              }`}
            >
              <span className="text-2xl" aria-hidden="true">🌿</span>
              <span>Yes</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('a_little')}
              className={`p-4 rounded-[22px] border border-amber-300/45 bg-amber-400/15 hover:bg-amber-400/25 text-[#ecfdf5] font-bold text-sm sm:text-base transition-all motion-safe:hover:-translate-y-1 motion-safe:active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 flex flex-col items-center gap-1.5 disabled:opacity-60 ${
                selectedRating === 'a_little' ? 'ring-2 ring-amber-300 mindora-bounce-once' : ''
              }`}
            >
              <span className="text-2xl" aria-hidden="true">🌤️</span>
              <span>A little</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('no')}
              className={`p-4 rounded-[22px] border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] text-[#ecfdf5] font-bold text-sm sm:text-base transition-all motion-safe:hover:-translate-y-1 motion-safe:active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#6ee7b7] flex flex-col items-center gap-1.5 disabled:opacity-60 ${
                selectedRating === 'no' ? 'ring-2 ring-white/50 mindora-bounce-once' : ''
              }`}
            >
              <span className="text-2xl" aria-hidden="true">☁️</span>
              <span>No</span>
            </button>
          </div>

          {selectedRating ? (
            <p role="status" className="text-xs font-semibold text-[#a3e635]">
              Thank you — your feedback quietly shapes what Mindora suggests next.
            </p>
          ) : (
            <p className="text-[11px] text-[#a7c4b8]">
              Your feedback quietly guides future recommendations.
            </p>
          )}

          {/* Optional extra context fields (completely optional, collapsed by default) */}
          <div className="pt-2 border-t border-white/10 text-left">
            <button
              type="button"
              onClick={() => setShowOptionalFeedback((prev) => !prev)}
              aria-expanded={showOptionalFeedback}
              className="text-xs font-semibold text-[#6ee7b7] hover:text-[#a3e635] flex items-center gap-1.5"
            >
              <span>{showOptionalFeedback ? '▾' : '▸'}</span>
              <span>Optional details (distress 0–10, discomfort, return check-in)</span>
            </button>

            {showOptionalFeedback && (
              <div className="mt-3 space-y-3 text-xs bg-[#071f19]/60 border border-white/10 rounded-2xl p-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 block">
                    <span className="text-[#a7c4b8] block">Distress before (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={distressBefore}
                      onChange={(e) => setDistressBefore(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#0b2a22] border border-white/20 text-[#ecfdf5]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[#a7c4b8] block">Distress after (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={distressAfter}
                      onChange={(e) => setDistressAfter(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#0b2a22] border border-white/20 text-[#ecfdf5]"
                    />
                  </label>
                </div>

                <label className="space-y-1 block">
                  <span className="text-[#a7c4b8] block">Which concern did it help? (optional)</span>
                  <input
                    type="text"
                    maxLength={100}
                    autoComplete="off"
                    value={helpedConcern}
                    onChange={(e) => setHelpedConcern(e.target.value)}
                    placeholder="e.g. Exam stress, restlessness"
                    className="w-full px-2.5 py-1.5 rounded-xl bg-[#0b2a22] border border-white/20 text-[#ecfdf5]"
                  />
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#ecfdf5]">
                  <input
                    type="checkbox"
                    checked={uncomfortable}
                    onChange={(e) => setUncomfortable(e.target.checked)}
                    className="rounded border-white/30"
                  />
                  <span>This exercise felt uncomfortable (avoid recommending automatically)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#ecfdf5]">
                  <input
                    type="checkbox"
                    checked={scheduleFollowup}
                    onChange={(e) => setScheduleFollowup(e.target.checked)}
                    className="rounded border-white/30"
                  />
                  <span>Ask again inside Mindora when I return in ~15–20 min</span>
                </label>
              </div>
            )}
          </div>
        </div>

        <div>
          <button
            type="button"
            disabled={submittingFeedback}
            onClick={() => router.push('/dashboard')}
            className="text-xs text-[#a7c4b8] hover:text-[#ecfdf5] underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded"
          >
            Skip feedback and view dashboard
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 3: Active Activity Player
  return (
    <div className="space-y-6 flex-1 flex flex-col justify-between mindora-page-enter">
      {/* Top Header Bar with Prominent ALWAYS-VISIBLE STOP BUTTON */}
      <div className="flex items-center justify-between pb-4 border-b border-white/15">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#6ee7b7]">
            {activity.type} practice
          </span>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#ecfdf5] tracking-tight">
            {activity.title}
          </h1>
        </div>

        {/* STOP BUTTON */}
        <button
          type="button"
          onClick={() => setShowStopConfirm(true)}
          className="px-4 py-2 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 border border-rose-300/40 font-bold text-xs sm:text-sm transition-colors flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
          aria-label="Stop activity"
        >
          <span className="w-2.5 h-2.5 rounded-xs bg-rose-300" aria-hidden="true" />
          <span>Stop</span>
        </button>
      </div>

      {/* Activity-Specific Player Area */}
      <div className="flex-1 flex flex-col items-center justify-center py-4 sm:py-6">
        {activity.type === 'breathing' && (
          <BreathingPlayer
            activity={activity}
            customization={customization}
            onComplete={handleCompleteActivity}
          />
        )}

        {activity.type === 'grounding' && (
          <GroundingPlayer
            activity={activity}
            customization={customization}
            onComplete={handleCompleteActivity}
          />
        )}

        {activity.type === 'journaling' && (
          <JournalingPlayer
            sessionId={sessionId}
            activity={activity}
            customization={customization}
            onComplete={handleCompleteActivity}
          />
        )}

        {activity.type === 'break' && (
          <BreakPlayer
            activity={activity}
            customization={customization}
            onComplete={handleCompleteActivity}
          />
        )}
      </div>

      {/* Stop Confirmation Dialog */}
      {showStopConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="stop-dialog-title"
          className="fixed inset-0 z-50 bg-[#041410]/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#0e352b] border border-white/20 rounded-[28px] p-6 max-w-sm w-full space-y-4 shadow-2xl text-[#ecfdf5]">
            <h3 id="stop-dialog-title" className="text-lg font-extrabold text-[#ecfdf5]">
              Stop this practice?
            </h3>
            <p className="text-sm text-[#a7c4b8] leading-relaxed">
              You can stop anytime without pressure. Would you like to continue or end this practice?
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowStopConfirm(false)}
                  className="flex-1 py-2.5 px-4 rounded-full border border-white/20 bg-white/10 text-[#ecfdf5] font-semibold text-sm hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
                >
                  Continue
                </button>
                <button
                  type="button"
                  onClick={() => handleStop(false)}
                  className="flex-1 py-2.5 px-4 rounded-full bg-rose-500 hover:bg-rose-600 text-white font-bold text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                >
                  End Now
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleStop(true)}
                className="w-full py-2 px-4 rounded-full border border-rose-300/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-100 text-xs font-semibold"
              >
                End &amp; mark uncomfortable (avoid automatically)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 1: Layered-Leaf Breathing Player with Countdown Ring
// ------------------------------------------------------------- //
interface BreathingStep {
  label: string;
  duration: number;
  scaleClass: string;
}

function getBreathingPattern(
  activityId: string,
  pacing?: ExerciseCustomization['pacing']
): BreathingStep[] {
  if (activityId === '4-7-8-breathing') {
    return [
      { label: 'Inhale', duration: 4, scaleClass: 'scale-125' },
      { label: 'Hold', duration: pacing === 'gentle' ? 4 : 7, scaleClass: 'scale-125' },
      { label: 'Exhale', duration: pacing === 'gentle' ? 6 : 8, scaleClass: 'scale-90' },
    ];
  }
  if (activityId === 'physiological-sigh') {
    return [
      { label: 'Deep Inhale', duration: 2, scaleClass: 'scale-115' },
      { label: 'Top Inhale', duration: 1, scaleClass: 'scale-125' },
      { label: 'Long Sigh', duration: 4, scaleClass: 'scale-90' },
    ];
  }
  if (pacing === 'gentle') {
    return [
      { label: 'Inhale', duration: 4, scaleClass: 'scale-125' },
      { label: 'Soft Hold', duration: 2, scaleClass: 'scale-125' },
      { label: 'Slow Exhale', duration: 6, scaleClass: 'scale-90' },
    ];
  }
  return [
    { label: 'Inhale', duration: 4, scaleClass: 'scale-125' },
    { label: 'Hold', duration: 4, scaleClass: 'scale-125' },
    { label: 'Exhale', duration: 4, scaleClass: 'scale-90' },
    { label: 'Hold', duration: 4, scaleClass: 'scale-90' },
  ];
}

function BreathingPlayer({
  activity,
  customization,
  onComplete,
}: {
  activity: Activity;
  customization?: ExerciseCustomization;
  onComplete: () => void;
}) {
  const pattern = getBreathingPattern(activity.id, customization?.pacing);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepSecondsLeft, setStepSecondsLeft] = useState(pattern[0].duration);
  const [isPaused, setIsPaused] = useState(false);
  const effectiveMinutes = customization?.duration_minutes ?? activity.duration_minutes;
  const [totalSecondsLeft, setTotalSecondsLeft] = useState(Math.max(60, effectiveMinutes * 60));

  const currentStep = pattern[stepIndex];

  useEffect(() => {
    if (isPaused) return;

    const timer = setInterval(() => {
      setStepSecondsLeft((prev) => {
        if (prev <= 1) {
          const nextIndex = (stepIndex + 1) % pattern.length;
          setStepIndex(nextIndex);
          return pattern[nextIndex].duration;
        }
        return prev - 1;
      });

      setTotalSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isPaused, stepIndex, pattern, onComplete]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // Phase countdown ring math
  const ringRadius = 114;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const phaseProgress = Math.max(0, Math.min(1, stepSecondsLeft / currentStep.duration));
  const ringDashOffset = ringCircumference * (1 - phaseProgress);
  const leavesOpen = currentStep.scaleClass !== 'scale-90';

  return (
    <div className="w-full flex flex-col items-center justify-center space-y-8 my-auto">
      {/* Layered-Leaf Breathing Visual + SVG Countdown Ring */}
      <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
        {/* Background leaf bloom layers behind the breathing orb that open on inhale & close on exhale */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          {[
            { angle: -52, color: 'rgba(110, 231, 183, 0.24)', stroke: 'rgba(110, 231, 183, 0.45)', dist: 54 },
            { angle: 52, color: 'rgba(110, 231, 183, 0.24)', stroke: 'rgba(110, 231, 183, 0.45)', dist: 54 },
            { angle: -24, color: 'rgba(163, 230, 53, 0.2)', stroke: 'rgba(163, 230, 53, 0.45)', dist: 46 },
            { angle: 24, color: 'rgba(163, 230, 53, 0.2)', stroke: 'rgba(163, 230, 53, 0.45)', dist: 46 },
          ].map((leaf, i) => (
            <svg
              key={i}
              viewBox="0 0 80 140"
              className="absolute w-24 h-40 transition-transform ease-in-out motion-reduce:transition-none"
              style={{
                transitionDuration: `${currentStep.duration}s`,
                transform: leavesOpen
                  ? `rotate(${leaf.angle}deg) translateY(-${leaf.dist}px) scale(1.12)`
                  : `rotate(${leaf.angle * 0.25}deg) translateY(-12px) scale(0.76)`,
              }}
              fill="none"
            >
              <path
                d="M40 8C58 34 66 64 66 94C66 116 54 130 40 134C26 130 14 116 14 94C14 64 22 34 40 8Z"
                fill={leaf.color}
                stroke={leaf.stroke}
                strokeWidth="1.5"
              />
              <path d="M40 24V124" stroke={leaf.stroke} strokeWidth="1" strokeDasharray="3 4" />
            </svg>
          ))}
        </div>

        {/* Ambient forest glow */}
        <div
          aria-hidden="true"
          className={`absolute inset-6 rounded-full bg-[#6ee7b7]/15 blur-2xl transition-transform ease-in-out motion-reduce:transition-none motion-reduce:transform-none ${currentStep.scaleClass}`}
          style={{ transitionDuration: `${currentStep.duration}s` }}
        />

        {/* Countdown Ring */}
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 260 260" aria-hidden="true">
          <circle
            cx="130"
            cy="130"
            r={ringRadius}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="6"
          />
          <circle
            cx="130"
            cy="130"
            r={ringRadius}
            fill="none"
            stroke="#a3e635"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={ringDashOffset}
            className="transition-all duration-700 linear motion-reduce:transition-none"
          />
        </svg>

        {/* Original Layered-Leaf Botanical Bloom (expands/holds/contracts) */}
        <div
          aria-hidden="true"
          className={`relative z-10 w-48 h-48 flex items-center justify-center transition-transform ease-in-out motion-reduce:transition-none motion-reduce:transform-none ${currentStep.scaleClass}`}
          style={{ transitionDuration: `${currentStep.duration}s` }}
        >
          <svg className="w-full h-full" viewBox="0 0 200 200" fill="none">
            {/* Four overlapping translucent leaves */}
            <path
              d="M100 18C124 46 132 72 132 100C132 128 124 154 100 182C76 154 68 128 68 100C68 72 76 46 100 18Z"
              fill="rgba(110, 231, 183, 0.22)"
              stroke="rgba(110, 231, 183, 0.55)"
              strokeWidth="1.5"
            />
            <path
              d="M100 18C124 46 132 72 132 100C132 128 124 154 100 182C76 154 68 128 68 100C68 72 76 46 100 18Z"
              transform="rotate(45 100 100)"
              fill="rgba(163, 230, 53, 0.16)"
              stroke="rgba(163, 230, 53, 0.45)"
              strokeWidth="1.5"
            />
            <path
              d="M100 18C124 46 132 72 132 100C132 128 124 154 100 182C76 154 68 128 68 100C68 72 76 46 100 18Z"
              transform="rotate(90 100 100)"
              fill="rgba(110, 231, 183, 0.18)"
              stroke="rgba(110, 231, 183, 0.45)"
              strokeWidth="1.5"
            />
            <path
              d="M100 18C124 46 132 72 132 100C132 128 124 154 100 182C76 154 68 128 68 100C68 72 76 46 100 18Z"
              transform="rotate(135 100 100)"
              fill="rgba(236, 253, 245, 0.1)"
              stroke="rgba(236, 253, 245, 0.35)"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        {/* Central Phase Readout */}
        <div className="absolute z-20 w-32 h-32 rounded-full bg-[#0b2a22]/90 backdrop-blur-md border border-white/25 shadow-xl flex flex-col items-center justify-center text-center p-3">
          <span className="text-xs uppercase tracking-wider font-extrabold text-[#6ee7b7] mb-0.5">
            {currentStep.label}
          </span>
          <span className="text-4xl font-black text-[#ecfdf5] tabular-nums">
            {stepSecondsLeft}
          </span>
        </div>
      </div>

      {/* Session progress and controls */}
      <div className="text-center space-y-4">
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          {customization?.discreet_mode && (
            <span className="px-2.5 py-0.5 rounded-full bg-[#6ee7b7]/15 border border-[#6ee7b7]/35 text-[#6ee7b7] font-semibold">
              Quiet / discreet pacing
            </span>
          )}
          <span className="text-sm font-semibold text-[#a7c4b8] tabular-nums">
            Remaining: <span className="text-[#ecfdf5]">{formatTime(totalSecondsLeft)}</span>
          </span>
        </div>

        {(customization?.optional_steps?.[0] || activity.safety_considerations?.[0]) && (
          <p className="text-xs text-[#a7c4b8] max-w-md mx-auto">
            {customization?.optional_steps?.[0] || activity.safety_considerations?.[0]}
          </p>
        )}

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setIsPaused(!isPaused)}
            className="px-5 py-2.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-[#ecfdf5] font-semibold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
          >
            {isPaused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={onComplete}
            className="px-6 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] font-extrabold text-sm transition-colors shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
          >
            Finish Early
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 2: Grounding Player (Swipe + Stepper + Dots)
// ------------------------------------------------------------- //
function GroundingPlayer({
  activity,
  customization,
  onComplete,
}: {
  activity: Activity;
  customization?: ExerciseCustomization;
  onComplete: () => void;
}) {
  const baseSteps = activity.steps || [];
  const trimmedSteps =
    customization?.guidance_length === 'short' && baseSteps.length > 3
      ? baseSteps.slice(0, 3)
      : baseSteps;
  const steps =
    customization?.optional_steps && customization.optional_steps.length > 0
      ? [...trimmedSteps, ...customization.optional_steps]
      : trimmedSteps;
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex === steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      onComplete();
    } else {
      setCurrentStepIndex((prev) => prev + 1);
    }
  };

  const handleBack = () => {
    if (!isFirst) {
      setCurrentStepIndex((prev) => prev - 1);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const deltaX = endX - touchStartX.current;
    touchStartX.current = null;
    if (deltaX < -45) {
      handleNext();
    } else if (deltaX > 45) {
      handleBack();
    }
  };

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col space-y-6 my-auto">
      {/* Progress Dots */}
      <div className="flex items-center justify-between text-xs font-bold text-[#a7c4b8]">
        <span className="text-[#ecfdf5]">
          Step {currentStepIndex + 1} of {steps.length}
        </span>
        <div className="flex gap-1.5" aria-label="Step progress">
          {steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Go to step ${idx + 1}`}
              onClick={() => setCurrentStepIndex(idx)}
              className={`h-2 rounded-full transition-all motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] ${
                idx === currentStepIndex
                  ? 'w-7 bg-[#a3e635]'
                  : idx < currentStepIndex
                  ? 'w-2.5 bg-[#6ee7b7]'
                  : 'w-2.5 bg-white/20'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Swipeable Step Content Card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="forest-glass-strong p-6 sm:p-8 shadow-xl min-h-[220px] flex flex-col justify-center text-center space-y-4 select-none"
      >
        <div className="mx-auto w-12 h-12 rounded-2xl bg-[#6ee7b7]/15 border border-[#6ee7b7]/35 flex items-center justify-center text-2xl" aria-hidden="true">
          🌿
        </div>
        <p className="text-lg sm:text-xl font-semibold text-[#ecfdf5] leading-relaxed">
          {steps[currentStepIndex]}
        </p>
        <span className="text-[11px] text-[#a7c4b8] sm:hidden">
          Swipe card left or right, or tap buttons below
        </span>
      </div>

      {/* Step navigation buttons */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handleBack}
          disabled={isFirst}
          className="px-5 py-2.5 rounded-full border border-white/20 bg-white/10 text-[#ecfdf5] font-semibold text-sm hover:bg-white/20 disabled:opacity-30 disabled:pointer-events-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
        >
          ← Back
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="px-6 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] font-extrabold text-sm transition-colors shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
        >
          {isLast ? 'Complete Practice →' : 'Next Step →'}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 3: Journaling Player (With Save Confirmation)
// ------------------------------------------------------------- //
function JournalingPlayer({
  sessionId,
  activity,
  customization,
  onComplete,
}: {
  sessionId: string;
  activity: Activity;
  customization?: ExerciseCustomization;
  onComplete: () => void;
}) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const prompt =
    customization?.reflection_prompt ||
    activity.steps?.[1] ||
    activity.description ||
    'Take a quiet breath and write whatever comes to mind.';

  const handleSave = async () => {
    try {
      setSaving(true);
      if (text.trim()) {
        await fetch('/api/journal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            prompt,
            text: text.trim(),
          }),
        });
        setSavedNotice(true);
      }
      onComplete();
    } catch {
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col space-y-5 my-auto">
      {/* Prompt Card */}
      <div className="forest-glass p-5 border border-[#6ee7b7]/35 space-y-1.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#6ee7b7]">
          Reflective Prompt
        </span>
        <p className="text-sm sm:text-base font-semibold text-[#ecfdf5] leading-relaxed">
          {prompt}
        </p>
        {customization?.contextual_example && (
          <p className="text-xs text-[#a7c4b8] pt-1">
            {customization.contextual_example}
          </p>
        )}
      </div>

      {/* Journal Textarea */}
      <div className="forest-glass p-4 space-y-2">
        <textarea
          name="journal-entry"
          autoComplete="off"
          data-lpignore="true"
          rows={6}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (savedNotice) setSavedNotice(false);
          }}
          placeholder="Write freely here. This entry is stored privately on your device and will never be shared..."
          className="w-full p-4 rounded-2xl border border-white/15 bg-[#071f19]/60 placeholder:text-[#a7c4b8]/75 text-[#ecfdf5] text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-[#a3e635] focus:border-transparent transition-all resize-none"
        />
        <div className="flex justify-between items-center text-xs text-[#a7c4b8] px-1">
          <span>
            {savedNotice ? (
              <span className="text-[#a3e635] font-semibold">✓ Saved privately to your device</span>
            ) : (
              'Stored privately on your device'
            )}
          </span>
          <span className="tabular-nums">{text.length} characters</span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onComplete}
          className="text-xs text-[#a7c4b8] hover:text-[#ecfdf5] underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded"
        >
          Skip writing and finish
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-6 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] font-extrabold text-sm transition-colors shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save & Finish →'}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 4: Break Player
// ------------------------------------------------------------- //
function BreakPlayer({
  activity,
  customization,
  onComplete,
}: {
  activity: Activity;
  customization?: ExerciseCustomization;
  onComplete: () => void;
}) {
  const effectiveMinutes = customization?.duration_minutes ?? activity.duration_minutes;
  const totalDuration = Math.max(60, effectiveMinutes * 60);
  const [secondsLeft, setSecondsLeft] = useState(totalDuration);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (isPaused) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isPaused, onComplete]);

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const suggestions = activity.steps || [
    'Push back your chair and step away from the screen.',
    'Gaze out a window at something in the distance.',
    'Roll your shoulders and drink a glass of fresh water.',
  ];

  const radius = 58;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ * (1 - secondsLeft / totalDuration);

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col items-center text-center space-y-6 my-auto">
      {/* Countdown Ring Card */}
      <div className="forest-glass-strong p-6 w-full flex flex-col items-center space-y-2">
        <div className="relative w-36 h-36 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 132 132" aria-hidden="true">
            <circle cx="66" cy="66" r={radius} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="6" />
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke="#a3e635"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 linear motion-reduce:transition-none"
            />
          </svg>
          <div className="absolute text-3xl sm:text-4xl font-black text-[#ecfdf5] tabular-nums">
            {formatTime(secondsLeft)}
          </div>
        </div>
        <p className="text-xs text-[#6ee7b7] font-bold uppercase tracking-wider">Break in progress</p>
      </div>

      {/* Suggestions List */}
      <div className="forest-glass p-5 text-left w-full space-y-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#6ee7b7]">
          Gentle Suggestions
        </span>
        <ul className="space-y-2 text-sm text-[#ecfdf5]">
          {suggestions.map((step, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="text-[#a3e635] font-bold" aria-hidden="true">•</span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Controls */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setIsPaused(!isPaused)}
          className="px-5 py-2.5 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-[#ecfdf5] font-semibold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
        >
          {isPaused ? 'Resume' : 'Pause'}
        </button>

        <button
          type="button"
          onClick={onComplete}
          className="px-6 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] font-extrabold text-sm transition-colors shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
        >
          Finish Break Early →
        </button>
      </div>
    </div>
  );
}
