'use client';

import React, { useEffect, useState, use, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Activity, ExerciseCustomization, Rating, Session } from '@/types';
import { MindoraLeafMark, FernSprig, AcornMark } from '@/components/BotanicalMarks';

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
        <div className="w-8 h-8 border-2 border-[#8aa66b] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#b9bfa9] font-medium">Preparing your quiet space...</p>
      </div>
    );
  }

  if (error || !activity || !session) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 forest-glass text-left space-y-4">
        <h2 className="text-xl font-bold text-[#efe8d6]">Activity Not Found</h2>
        <p className="text-sm text-[#b9bfa9]">{error || 'Session could not be located.'}</p>
        <Link
          href="/"
          className="inline-block earthy-btn-primary px-5 py-2.5 text-sm font-bold"
        >
          Return to Check-in
        </Link>
      </div>
    );
  }

  // SCREEN 4: Feedback Screen
  if (isCompleted) {
    return (
      <div className="max-w-lg mx-auto my-auto p-6 sm:p-8 forest-glass-strong text-left space-y-6 mindora-page-enter">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[rgba(239,232,214,0.14)]">
          <div className="space-y-1">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#efe8d6]">
              Activity Finished
            </h2>
            <p className="text-[#b9bfa9] text-sm sm:text-base">
              Take a moment to notice how your body feels right now.
            </p>
          </div>
          <MindoraLeafMark className="w-7 h-7 text-[#8aa66b] shrink-0" />
        </div>

        <div className="earthy-paper-card p-4 sm:p-5 space-y-4">
          <p className="font-bold text-[#2b2a22] text-base">
            Was this activity helpful?
          </p>

          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('yes')}
              className={`p-3.5 rounded-[6px] border-[1.5px] bg-[#f1ead8] hover:bg-[#e5dec8] text-[#2b2a22] font-bold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] flex flex-col items-center gap-1.5 disabled:opacity-60 cursor-pointer ${
                selectedRating === 'yes' ? 'border-[#6b8f4e] bg-[#e2e7d5] mindora-bounce-once' : 'border-[#5a4632]/35'
              }`}
            >
              <FernSprig className="w-6 h-6 text-[#6b8f4e]" />
              <span>Yes</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('a_little')}
              className={`p-3.5 rounded-[6px] border-[1.5px] bg-[#f1ead8] hover:bg-[#e5dec8] text-[#2b2a22] font-bold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] flex flex-col items-center gap-1.5 disabled:opacity-60 cursor-pointer ${
                selectedRating === 'a_little' ? 'border-[#c9a227] bg-[#efe5c8] mindora-bounce-once' : 'border-[#5a4632]/35'
              }`}
            >
              <AcornMark className="w-6 h-6 text-[#c9a227]" />
              <span>A little</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('no')}
              className={`p-3.5 rounded-[6px] border-[1.5px] bg-[#f1ead8] hover:bg-[#e5dec8] text-[#2b2a22] font-bold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] flex flex-col items-center gap-1.5 disabled:opacity-60 cursor-pointer ${
                selectedRating === 'no' ? 'border-[#964f29] bg-[#ead9ce] mindora-bounce-once' : 'border-[#5a4632]/35'
              }`}
            >
              <MindoraLeafMark className="w-6 h-6 text-[#5a4632]" />
              <span>No</span>
            </button>
          </div>

          {selectedRating ? (
            <p role="status" className="text-xs font-bold text-[#4e6a37]">
              Thank you — your feedback quietly shapes what Mindora suggests next.
            </p>
          ) : (
            <p className="text-xs text-[#5a4632]">
              Your feedback quietly guides future recommendations.
            </p>
          )}

          {/* Optional extra context fields */}
          <div className="pt-2 border-t border-[#5a4632]/20 text-left">
            <button
              type="button"
              onClick={() => setShowOptionalFeedback((prev) => !prev)}
              aria-expanded={showOptionalFeedback}
              className="text-xs font-bold text-[#5a4632] hover:text-[#2b2a22] underline flex items-center gap-1.5"
            >
              <span>{showOptionalFeedback ? '▾' : '▸'}</span>
              <span>Optional details (distress 0–10, discomfort, return check-in)</span>
            </button>

            {showOptionalFeedback && (
              <div className="mt-3 space-y-3 text-xs bg-[#e8dec7] border border-[#5a4632]/25 rounded-[6px] p-3.5 text-[#2b2a22]">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 block">
                    <span className="text-[#5a4632] font-semibold block">Distress before (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={distressBefore}
                      onChange={(e) => setDistressBefore(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-2.5 py-1.5 rounded-[4px] bg-[#f1ead8] border border-[#5a4632]/35 text-[#2b2a22]"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[#5a4632] font-semibold block">Distress after (0–10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={distressAfter}
                      onChange={(e) => setDistressAfter(e.target.value)}
                      placeholder="Optional"
                      className="w-full px-2.5 py-1.5 rounded-[4px] bg-[#f1ead8] border border-[#5a4632]/35 text-[#2b2a22]"
                    />
                  </label>
                </div>

                <label className="space-y-1 block">
                  <span className="text-[#5a4632] font-semibold block">Which concern did it help? (optional)</span>
                  <input
                    type="text"
                    maxLength={100}
                    autoComplete="off"
                    value={helpedConcern}
                    onChange={(e) => setHelpedConcern(e.target.value)}
                    placeholder="e.g. Exam stress, restlessness"
                    className="w-full px-2.5 py-1.5 rounded-[4px] bg-[#f1ead8] border border-[#5a4632]/35 text-[#2b2a22]"
                  />
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#2b2a22]">
                  <input
                    type="checkbox"
                    checked={uncomfortable}
                    onChange={(e) => setUncomfortable(e.target.checked)}
                    className="rounded border-[#5a4632]"
                  />
                  <span>This exercise felt uncomfortable (avoid recommending automatically)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[#2b2a22]">
                  <input
                    type="checkbox"
                    checked={scheduleFollowup}
                    onChange={(e) => setScheduleFollowup(e.target.checked)}
                    className="rounded border-[#5a4632]"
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
            className="text-xs text-[#b9bfa9] hover:text-[#efe8d6] underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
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
      <div className="flex items-center justify-between pb-4 border-b border-[rgba(239,232,214,0.14)]">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-[#8aa66b]">
            {activity.type} practice
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-[#efe8d6] tracking-tight">
            {activity.title}
          </h1>
        </div>

        {/* STOP BUTTON */}
        <button
          type="button"
          onClick={() => setShowStopConfirm(true)}
          className="px-4 py-2 rounded-[6px] bg-[#5a4632] hover:bg-[#964f29] text-[#efe8d6] border border-[#b5653a] font-bold text-xs sm:text-sm transition-colors flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] cursor-pointer"
          aria-label="Stop activity"
        >
          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#efe8d6]" aria-hidden="true" />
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
          className="fixed inset-0 z-50 bg-[#151d17]/85 flex items-center justify-center p-4"
        >
          <div className="bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.28)] rounded-[8px] p-6 max-w-sm w-full space-y-4 text-[#efe8d6]">
            <h3 id="stop-dialog-title" className="text-lg font-bold text-[#efe8d6]">
              Stop this practice?
            </h3>
            <p className="text-sm text-[#b9bfa9] leading-relaxed">
              You can stop anytime without pressure. Would you like to continue or end this practice?
            </p>
            <div className="flex flex-col gap-2 pt-2">
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowStopConfirm(false)}
                  className="flex-1 py-2.5 px-4 earthy-btn-secondary font-semibold text-sm cursor-pointer"
                >
                  Continue
                </button>
                <button
                  type="button"
                  onClick={() => handleStop(false)}
                  className="flex-1 py-2.5 px-4 earthy-btn-primary font-bold text-sm cursor-pointer"
                >
                  End Now
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleStop(true)}
                className="w-full py-2 px-4 rounded-[6px] border border-[#b5653a]/60 bg-[#5a4632]/40 hover:bg-[#5a4632]/70 text-[#efe8d6] text-xs font-semibold cursor-pointer"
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

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('mindora-breath-phase', { detail: leavesOpen }));
  }, [leavesOpen]);

  return (
    <div className="w-full flex flex-col items-center justify-center space-y-8 my-auto">
      {/* Concentric Tree-Ring & Layered Botanical Leaf Breathing Visual (no neon/glow) */}
      <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center">
        {/* Background leaf petals opening on inhale & closing on exhale */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          {[
            { angle: -52, fill: 'rgba(107, 143, 78, 0.24)', stroke: 'rgba(138, 166, 107, 0.55)', dist: 50 },
            { angle: 52, fill: 'rgba(107, 143, 78, 0.24)', stroke: 'rgba(138, 166, 107, 0.55)', dist: 50 },
            { angle: -24, fill: 'rgba(181, 101, 58, 0.16)', stroke: 'rgba(181, 101, 58, 0.45)', dist: 42 },
            { angle: 24, fill: 'rgba(181, 101, 58, 0.16)', stroke: 'rgba(181, 101, 58, 0.45)', dist: 42 },
          ].map((leaf, i) => (
            <svg
              key={i}
              viewBox="0 0 80 140"
              className="absolute w-24 h-40 transition-transform ease-in-out motion-reduce:transition-none"
              style={{
                transitionDuration: `${currentStep.duration}s`,
                transform: leavesOpen
                  ? `rotate(${leaf.angle}deg) translateY(-${leaf.dist}px) scale(1.1)`
                  : `rotate(${leaf.angle * 0.25}deg) translateY(-10px) scale(0.76)`,
              }}
              fill="none"
            >
              <path
                d="M40 8C58 34 66 64 66 94C66 116 54 130 40 134C26 130 14 116 14 94C14 64 22 34 40 8Z"
                fill={leaf.fill}
                stroke={leaf.stroke}
                strokeWidth="1.5"
              />
              <path d="M40 24V124" stroke={leaf.stroke} strokeWidth="1" strokeDasharray="3 4" />
            </svg>
          ))}
        </div>

        {/* Countdown Ring */}
        <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 260 260" aria-hidden="true">
          <circle
            cx="130"
            cy="130"
            r={ringRadius}
            fill="none"
            stroke="rgba(239,232,214,0.14)"
            strokeWidth="5"
          />
          <circle
            cx="130"
            cy="130"
            r={ringRadius}
            fill="none"
            stroke="#c9a227"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={ringDashOffset}
            className="transition-all duration-700 linear motion-reduce:transition-none"
          />
        </svg>

        {/* Concentric Tree-Ring Circles (expand & contract calmly in moss & bark tones) */}
        <div
          aria-hidden="true"
          className={`relative z-10 w-48 h-48 flex items-center justify-center transition-transform ease-in-out motion-reduce:transition-none motion-reduce:transform-none ${currentStep.scaleClass}`}
          style={{ transitionDuration: `${currentStep.duration}s` }}
        >
          <svg className="w-full h-full" viewBox="0 0 200 200" fill="none">
            <circle cx="100" cy="100" r="88" stroke="#6b8f4e" strokeOpacity="0.45" strokeWidth="1.6" />
            <circle cx="100" cy="100" r="76" stroke="#8aa66b" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="6 4" />
            <circle cx="100" cy="100" r="64" stroke="#b5653a" strokeOpacity="0.4" strokeWidth="1.4" />
            <path
              d="M100 18C124 46 132 72 132 100C132 128 124 154 100 182C76 154 68 128 68 100C68 72 76 46 100 18Z"
              fill="rgba(107, 143, 78, 0.2)"
              stroke="#8aa66b"
              strokeOpacity="0.65"
              strokeWidth="1.5"
            />
            <path
              d="M100 18C124 46 132 72 132 100C132 128 124 154 100 182C76 154 68 128 68 100C68 72 76 46 100 18Z"
              transform="rotate(90 100 100)"
              fill="rgba(138, 166, 107, 0.16)"
              stroke="#8aa66b"
              strokeOpacity="0.5"
              strokeWidth="1.5"
            />
          </svg>
        </div>

        {/* Central Matte Phase Readout */}
        <div className="absolute z-20 w-32 h-32 rounded-full bg-[#26352b] border-2 border-[#8aa66b]/55 flex flex-col items-center justify-center text-center p-3">
          <span className="text-xs uppercase tracking-wider font-bold text-[#8aa66b] mb-0.5">
            {currentStep.label}
          </span>
          <span className="font-display text-4xl font-bold text-[#efe8d6] tabular-nums">
            {stepSecondsLeft}
          </span>
        </div>
      </div>

      {/* Session progress and controls */}
      <div className="text-center space-y-4">
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          {customization?.discreet_mode && (
            <span className="px-2.5 py-0.5 rounded-[4px] bg-[#2a3a2f] border border-[#8aa66b]/45 text-[#8aa66b] font-semibold">
              Quiet / discreet pacing
            </span>
          )}
          <span className="text-sm font-semibold text-[#b9bfa9] tabular-nums">
            Remaining: <span className="text-[#efe8d6]">{formatTime(totalSecondsLeft)}</span>
          </span>
        </div>

        {(customization?.optional_steps?.[0] || activity.safety_considerations?.[0]) && (
          <p className="text-xs text-[#b9bfa9] max-w-md mx-auto">
            {customization?.optional_steps?.[0] || activity.safety_considerations?.[0]}
          </p>
        )}

        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setIsPaused(!isPaused)}
            className="earthy-btn-secondary px-5 py-2.5 font-semibold text-sm cursor-pointer"
          >
            {isPaused ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={onComplete}
            className="earthy-btn-primary px-6 py-2.5 font-bold text-sm cursor-pointer"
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
      <div className="flex items-center justify-between text-xs font-bold text-[#b9bfa9]">
        <span className="text-[#efe8d6]">
          Step {currentStepIndex + 1} of {steps.length}
        </span>
        <div className="flex gap-1.5" aria-label="Step progress">
          {steps.map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Go to step ${idx + 1}`}
              onClick={() => setCurrentStepIndex(idx)}
              className={`h-2 rounded-[2px] transition-all motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${
                idx === currentStepIndex
                  ? 'w-7 bg-[#b5653a]'
                  : idx < currentStepIndex
                  ? 'w-2.5 bg-[#8aa66b]'
                  : 'w-2.5 bg-[rgba(239,232,214,0.2)]'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Swipeable Paper Step Content Card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="earthy-paper-card p-6 sm:p-8 min-h-[220px] flex flex-col justify-center text-left space-y-4 select-none"
      >
        <FernSprig className="w-7 h-7 text-[#6b8f4e]" />
        <p className="text-lg sm:text-xl font-medium text-[#2b2a22] leading-relaxed">
          {steps[currentStepIndex]}
        </p>
        <span className="text-xs text-[#5a4632] sm:hidden">
          Swipe card left or right, or tap buttons below
        </span>
      </div>

      {/* Step navigation buttons */}
      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handleBack}
          disabled={isFirst}
          className="earthy-btn-secondary px-5 py-2.5 font-semibold text-sm disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          ← Back
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="earthy-btn-primary px-6 py-2.5 font-bold text-sm cursor-pointer"
        >
          {isLast ? 'Complete Practice →' : 'Next Step →'}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 3: Journaling Player (Cream Notebook Field)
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
      <div className="forest-glass p-5 space-y-1.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#8aa66b]">
          Reflective Prompt
        </span>
        <p className="font-display text-base sm:text-lg font-semibold text-[#efe8d6] leading-relaxed">
          {prompt}
        </p>
        {customization?.contextual_example && (
          <p className="text-xs text-[#b9bfa9] pt-1">
            {customization.contextual_example}
          </p>
        )}
      </div>

      {/* Cream Paper Journal Textarea */}
      <div className="earthy-paper-card p-4 space-y-2">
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
          className="w-full p-3.5 earthy-paper-input text-base resize-none"
        />
        <div className="flex justify-between items-center text-xs text-[#5a4632] px-1">
          <span>
            {savedNotice ? (
              <span className="text-[#4e6a37] font-bold">✓ Saved privately to your device</span>
            ) : (
              'Stored privately on your device'
            )}
          </span>
          <span className="tabular-nums font-semibold">{text.length} characters</span>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={onComplete}
          className="text-xs text-[#b9bfa9] hover:text-[#efe8d6] underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
        >
          Skip writing and finish
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="earthy-btn-primary px-6 py-2.5 font-bold text-sm cursor-pointer disabled:opacity-50"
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
            <circle cx="66" cy="66" r={radius} fill="none" stroke="rgba(239,232,214,0.16)" strokeWidth="5" />
            <circle
              cx="66"
              cy="66"
              r={radius}
              fill="none"
              stroke="#c9a227"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              className="transition-all duration-700 linear motion-reduce:transition-none"
            />
          </svg>
          <div className="font-display absolute text-3xl sm:text-4xl font-bold text-[#efe8d6] tabular-nums">
            {formatTime(secondsLeft)}
          </div>
        </div>
        <p className="text-xs text-[#8aa66b] font-bold uppercase tracking-wider">Break in progress</p>
      </div>

      {/* Suggestions Paper Card */}
      <div className="earthy-paper-card p-5 text-left w-full space-y-3">
        <span className="text-xs font-bold uppercase tracking-wider text-[#5a4632]">
          Gentle Suggestions
        </span>
        <ul className="space-y-2 text-sm text-[#2b2a22]">
          {suggestions.map((step, idx) => (
            <li key={idx} className="flex items-start gap-2.5">
              <span className="text-[#964f29] font-bold" aria-hidden="true">•</span>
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
          className="earthy-btn-secondary px-5 py-2.5 font-semibold text-sm cursor-pointer"
        >
          {isPaused ? 'Resume' : 'Pause'}
        </button>

        <button
          type="button"
          onClick={onComplete}
          className="earthy-btn-primary px-6 py-2.5 font-bold text-sm cursor-pointer"
        >
          Finish Break Early →
        </button>
      </div>
    </div>
  );
}
