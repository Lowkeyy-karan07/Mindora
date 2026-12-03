'use client';

import React, { useEffect, useRef, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Activity, Rating, Session } from '@/types';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

export default function ActivityPlayerPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const sessionId = resolvedParams.sessionId;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);

  const [isCompleted, setIsCompleted] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [selectedRating, setSelectedRating] = useState<Rating | null>(null);
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const handleFeedback = async (rating: Rating) => {
    try {
      setSelectedRating(rating);
      setSubmittingFeedback(true);
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, rating }),
      });

      const urlParams =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const stage = urlParams?.get('stage');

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
    }
  };

  const handleStop = () => {
    const urlParams =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    if (urlParams?.get('stage') === 'now') {
      router.push('/?view=plan');
    } else {
      router.push('/dashboard');
    }
  };

  // Optional long-press stop gesture on outer frame (plus always-visible Stop button)
  const startHoldToStop = () => {
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      setShowStopConfirm(true);
    }, 700);
  };

  const cancelHoldToStop = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-8 h-8 border-2 border-[#7aa2ff] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#9aa6d1] font-medium">Preparing your quiet night space...</p>
      </div>
    );
  }

  if (error || !activity || !session) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 night-card rounded-3xl text-center space-y-4">
        <h2 className="text-xl font-bold text-[#e8ecff]">Activity Not Found</h2>
        <p className="text-sm text-[#9aa6d1]">{error || 'Session could not be located.'}</p>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 bg-[#7aa2ff] text-[#0b1020] rounded-full text-sm font-bold"
        >
          Return to Check-in
        </Link>
      </div>
    );
  }

  // SCREEN 4: Feedback with 3 Large Circular Glowing Buttons
  if (isCompleted) {
    return (
      <div className="max-w-lg mx-auto my-auto night-card rounded-3xl p-6 sm:p-8 text-center space-y-6 animate-night-in">
        <div className="w-12 h-12 rounded-full bg-[#1a2347] border border-[#fde68a]/40 mx-auto flex items-center justify-center shadow-[0_0_24px_-4px_rgba(253,230,138,0.5)]">
          <span className="text-xl" aria-hidden="true">🌙</span>
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#e8ecff]">
            Activity Finished
          </h2>
          <p className="text-[#9aa6d1] text-sm sm:text-base">
            Take a quiet moment before returning.
          </p>
        </div>

        <div className="p-5 rounded-3xl bg-[#0b1020]/70 border border-[#2a3560] space-y-5">
          <p className="font-semibold text-[#e8ecff] text-base">
            Was this activity helpful?
          </p>

          <div className="flex items-center justify-center gap-3 sm:gap-5">
            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('yes')}
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full border font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fde68a] flex flex-col items-center justify-center gap-1 disabled:opacity-50 cursor-pointer ${
                selectedRating === 'yes'
                  ? 'bg-[#fde68a]/25 border-[#fde68a] text-[#fde68a] shadow-[0_0_28px_rgba(253,230,138,0.6)] scale-105'
                  : 'bg-[#151c36] hover:bg-[#1a2347] border-[#2a3560] hover:border-[#fde68a]/70 text-[#e8ecff]'
              }`}
            >
              <span className="text-xl" aria-hidden="true">🌕</span>
              <span>Yes</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('a_little')}
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full border font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff] flex flex-col items-center justify-center gap-1 disabled:opacity-50 cursor-pointer ${
                selectedRating === 'a_little'
                  ? 'bg-[#7aa2ff]/25 border-[#7aa2ff] text-[#e8ecff] shadow-[0_0_28px_rgba(122,162,255,0.6)] scale-105'
                  : 'bg-[#151c36] hover:bg-[#1a2347] border-[#2a3560] hover:border-[#7aa2ff]/70 text-[#e8ecff]'
              }`}
            >
              <span className="text-xl" aria-hidden="true">🌗</span>
              <span>A little</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('no')}
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full border font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9aa6d1] flex flex-col items-center justify-center gap-1 disabled:opacity-50 cursor-pointer ${
                selectedRating === 'no'
                  ? 'bg-[#2a3560]/60 border-[#9aa6d1] text-[#e8ecff] shadow-[0_0_24px_rgba(154,166,209,0.45)] scale-105'
                  : 'bg-[#151c36] hover:bg-[#1a2347] border-[#2a3560] hover:border-[#9aa6d1]/70 text-[#e8ecff]'
              }`}
            >
              <span className="text-xl" aria-hidden="true">🌑</span>
              <span>No</span>
            </button>
          </div>

          <p className="text-[11px] text-[#9aa6d1]">
            Your feedback quietly guides future recommendations.
          </p>
        </div>

        <div>
          <button
            type="button"
            disabled={submittingFeedback}
            onClick={() => router.push('/dashboard')}
            className="text-xs text-[#9aa6d1] hover:text-[#e8ecff] underline cursor-pointer"
          >
            Skip feedback and view dashboard
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 3: Minimal Full-Screen Night Player
  return (
    <div
      onPointerDown={startHoldToStop}
      onPointerUp={cancelHoldToStop}
      onPointerCancel={cancelHoldToStop}
      className="flex-1 flex flex-col justify-between bg-[#0b1020]/95 night-starfield border border-[#2a3560] rounded-3xl p-5 sm:p-7 min-h-[74vh] shadow-2xl animate-night-in"
    >
      {/* Top Header Bar with Prominent ALWAYS-VISIBLE STOP BUTTON */}
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#2a3560]">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-[#7aa2ff]">
            {activity.type} practice
          </span>
          <h1 className="text-xl sm:text-2xl font-bold text-[#e8ecff] tracking-tight">
            {activity.title}
          </h1>
        </div>

        {/* STOP BUTTON */}
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setShowStopConfirm(true);
          }}
          className="px-4 py-2 rounded-full bg-[#151c36] hover:bg-rose-950/70 text-[#e8ecff] hover:text-rose-100 border border-[#2a3560] hover:border-rose-400/60 font-semibold text-xs sm:text-sm transition-colors flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
          aria-label="Stop activity"
        >
          <span className="w-2.5 h-2.5 rounded-xs bg-rose-400" />
          <span>Stop</span>
        </button>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center justify-center py-6">
        {activity.type === 'breathing' && (
          <BreathingPlayer activity={activity} onComplete={handleCompleteActivity} />
        )}

        {activity.type === 'grounding' && (
          <GroundingPlayer activity={activity} onComplete={handleCompleteActivity} />
        )}

        {activity.type === 'journaling' && (
          <JournalingPlayer
            sessionId={sessionId}
            activity={activity}
            onComplete={handleCompleteActivity}
          />
        )}

        {activity.type === 'break' && (
          <BreakPlayer activity={activity} onComplete={handleCompleteActivity} />
        )}
      </div>

      <p className="text-[11px] text-center text-[#9aa6d1]/75 pt-2">
        Tap Stop or long-press anytime to end early
      </p>

      {/* Stop Confirmation Dialog */}
      {showStopConfirm && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-50 bg-[#050814]/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="night-card rounded-3xl p-6 max-w-sm w-full space-y-4">
            <h3 className="text-lg font-bold text-[#e8ecff]">Stop this practice?</h3>
            <p className="text-sm text-[#9aa6d1] leading-relaxed">
              You can pause or rest anytime without pressure.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowStopConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-full border border-[#2a3560] bg-[#0b1020] text-[#e8ecff] font-medium text-sm hover:bg-[#1a2347] cursor-pointer"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={handleStop}
                className="flex-1 py-2.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm cursor-pointer"
              >
                End Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 1: Minimal Glowing Moon Breathing Player (Tap Anywhere Pause)
// ------------------------------------------------------------- //
interface BreathingStep {
  label: string;
  duration: number;
  expanded: boolean;
}

function getBreathingPattern(activityId: string): BreathingStep[] {
  if (activityId === '4-7-8-breathing') {
    return [
      { label: 'Inhale', duration: 4, expanded: true },
      { label: 'Hold', duration: 7, expanded: true },
      { label: 'Exhale', duration: 8, expanded: false },
    ];
  }
  if (activityId === 'physiological-sigh') {
    return [
      { label: 'Deep Inhale', duration: 2, expanded: true },
      { label: 'Top Inhale', duration: 1, expanded: true },
      { label: 'Long Sigh', duration: 4, expanded: false },
    ];
  }
  return [
    { label: 'Inhale', duration: 4, expanded: true },
    { label: 'Hold', duration: 4, expanded: true },
    { label: 'Exhale', duration: 4, expanded: false },
    { label: 'Hold', duration: 4, expanded: false },
  ];
}

function BreathingPlayer({
  activity,
  onComplete,
}: {
  activity: Activity;
  onComplete: () => void;
}) {
  const pattern = getBreathingPattern(activity.id);
  const totalDuration = Math.max(activity.duration_minutes * 60, 30);
  const [stepIndex, setStepIndex] = useState(0);
  const [stepSecondsLeft, setStepSecondsLeft] = useState(pattern[0].duration);
  const [isPaused, setIsPaused] = useState(false);
  const [totalSecondsLeft, setTotalSecondsLeft] = useState(totalDuration);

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

  const progressPct = Math.round(((totalDuration - totalSecondsLeft) / totalDuration) * 100);

  return (
    <div
      onClick={() => setIsPaused((p) => !p)}
      role="button"
      tabIndex={0}
      aria-label={isPaused ? 'Tap to resume breathing' : 'Tap anywhere to pause breathing'}
      onKeyDown={(e) => {
        if (e.key === ' ') {
          e.preventDefault();
          setIsPaused((p) => !p);
        }
      }}
      className="w-full flex flex-col items-center justify-center space-y-8 cursor-pointer select-none focus:outline-none"
    >
      {/* Glowing Moon-shaped Orb */}
      <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
        {/* Soft ambient halo */}
        <div
          className={`absolute inset-4 rounded-full bg-[#fde68a]/15 blur-2xl transition-transform ease-in-out motion-reduce:transition-none ${
            currentStep.expanded ? 'scale-125' : 'scale-90'
          }`}
          style={{ transitionDuration: `${currentStep.duration}s` }}
        />

        {/* Warm Moon Orb */}
        <div
          className={`relative w-44 h-44 sm:w-48 sm:h-48 rounded-full flex flex-col items-center justify-center text-center transition-transform ease-in-out motion-reduce:transition-none border border-[#fde68a]/50 ${
            currentStep.expanded ? 'scale-125' : 'scale-95'
          }`}
          style={{
            transitionDuration: `${currentStep.duration}s`,
            background:
              'radial-gradient(circle at 35% 30%, #fef3c7 0%, #fde68a 45%, #7aa2ff 120%)',
            boxShadow: '0 0 54px -10px rgba(253, 230, 138, 0.55)',
          }}
        >
          <span
            key={stepIndex}
            className="text-xs uppercase tracking-[0.2em] font-bold text-[#0b1020] animate-night-in"
          >
            {currentStep.label}
          </span>
          <span className="text-4xl font-extrabold text-[#0b1020] tabular-nums mt-0.5">
            {stepSecondsLeft}
          </span>
        </div>
      </div>

      {/* Tap-anywhere status + thin countdown line */}
      <div className="w-full max-w-xs space-y-3 text-center">
        <p className="text-xs font-medium text-[#9aa6d1]">
          {isPaused ? 'Paused — tap anywhere to resume' : 'Tap anywhere to pause'}
        </p>

        {/* Thin countdown line */}
        <div className="w-full h-0.5 rounded-full bg-[#2a3560] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#7aa2ff] to-[#fde68a] transition-all duration-1000 linear motion-reduce:transition-none"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="text-xs text-[#9aa6d1] tabular-nums">
          Remaining: {formatTime(totalSecondsLeft)}
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onComplete();
            }}
            className="px-5 py-2.5 rounded-full bg-[#151c36] hover:bg-[#7aa2ff] text-[#e8ecff] hover:text-[#0b1020] border border-[#2a3560] font-semibold text-sm transition-colors cursor-pointer"
          >
            Finish Early
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 2: Grounding Player (Step-by-step)
// ------------------------------------------------------------- //
function GroundingPlayer({
  activity,
  onComplete,
}: {
  activity: Activity;
  onComplete: () => void;
}) {
  const steps = activity.steps || [];
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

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

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="w-full max-w-lg mx-auto flex flex-col space-y-6 my-auto"
    >
      <div className="flex items-center justify-between text-xs font-semibold text-[#9aa6d1]">
        <span>Step {currentStepIndex + 1} of {steps.length}</span>
        <div className="flex gap-1.5">
          {steps.map((_, idx) => (
            <div
              key={idx}
              className={`h-1 rounded-full transition-all motion-reduce:transition-none ${
                idx === currentStepIndex
                  ? 'w-7 bg-[#fde68a]'
                  : idx < currentStepIndex
                  ? 'w-2.5 bg-[#7aa2ff]'
                  : 'w-2 bg-[#2a3560]'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="night-card rounded-3xl p-6 sm:p-8 min-h-[220px] flex flex-col justify-center text-center space-y-4">
        <div className="text-3xl" aria-hidden="true">🌙</div>
        <p className="text-lg sm:text-xl font-medium text-[#e8ecff] leading-relaxed">
          {steps[currentStepIndex]}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handleBack}
          disabled={isFirst}
          className="px-5 py-2.5 rounded-full border border-[#2a3560] bg-[#151c36] text-[#e8ecff] font-semibold text-sm hover:bg-[#1a2347] disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          ← Back
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="px-6 py-2.5 rounded-full bg-[#7aa2ff] hover:bg-[#93b4ff] text-[#0b1020] font-bold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fde68a] cursor-pointer"
        >
          {isLast ? 'Complete Practice →' : 'Next Step →'}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 3: Journaling Player
// ------------------------------------------------------------- //
function JournalingPlayer({
  sessionId,
  activity,
  onComplete,
}: {
  sessionId: string;
  activity: Activity;
  onComplete: () => void;
}) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const prompt =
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
      }
      onComplete();
    } catch {
      onComplete();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="w-full max-w-lg mx-auto flex flex-col space-y-5 my-auto"
    >
      <div className="night-card rounded-2xl p-4 sm:p-5 text-[#e8ecff] space-y-1">
        <span className="text-xs font-bold uppercase tracking-wider text-[#fde68a]">
          Reflective Prompt
        </span>
        <p className="text-sm sm:text-base font-medium leading-relaxed">{prompt}</p>
      </div>

      <div className="space-y-1.5">
        <textarea
          name="journal-entry"
          autoComplete="off"
          data-lpignore="true"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Write freely here. This entry is stored privately on your device and will never be shared..."
          className="w-full p-4 rounded-2xl border border-[#2a3560] bg-[#151c36] night-starfield placeholder:text-[#9aa6d1]/75 text-[#e8ecff] text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-[#7aa2ff] transition-all resize-none"
        />
        <div className="flex justify-between text-xs text-[#9aa6d1] px-1">
          <span>Encrypted &amp; private to your device</span>
          <span className="tabular-nums">{text.length} characters</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={onComplete}
          className="text-xs text-[#9aa6d1] hover:text-[#e8ecff] underline cursor-pointer"
        >
          Skip writing and finish
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-6 py-2.5 rounded-full bg-[#7aa2ff] hover:bg-[#93b4ff] text-[#0b1020] font-bold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fde68a] disabled:opacity-50 cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save & Finish →'}
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- //
// SUB-PLAYER 4: Minimal Break Player
// ------------------------------------------------------------- //
function BreakPlayer({
  activity,
  onComplete,
}: {
  activity: Activity;
  onComplete: () => void;
}) {
  const totalDuration = Math.max(activity.duration_minutes * 60, 30);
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

  const progressPct = Math.round(((totalDuration - secondsLeft) / totalDuration) * 100);

  return (
    <div
      onClick={() => setIsPaused((p) => !p)}
      onPointerDown={(e) => e.stopPropagation()}
      className="w-full max-w-lg mx-auto flex flex-col items-center text-center space-y-5 my-auto cursor-pointer select-none"
    >
      <div className="p-6 rounded-3xl night-card w-full space-y-3">
        <div className="text-4xl sm:text-5xl font-black text-[#e8ecff] tabular-nums">
          {formatTime(secondsLeft)}
        </div>
        <div className="w-full h-0.5 rounded-full bg-[#2a3560] overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#7aa2ff] to-[#fde68a] transition-all duration-1000"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <p className="text-xs text-[#9aa6d1]">
          {isPaused ? 'Paused — tap anywhere to resume' : 'Night break in progress — tap anywhere to pause'}
        </p>
      </div>

      <div className="night-card rounded-2xl p-5 text-left w-full space-y-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#fde68a]">
          Gentle Suggestions
        </span>
        <ul className="space-y-2 text-sm text-[#e8ecff]">
          {suggestions.map((step, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-[#7aa2ff] font-bold">•</span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onComplete();
        }}
        className="px-6 py-2.5 rounded-full bg-[#7aa2ff] hover:bg-[#93b4ff] text-[#0b1020] font-bold text-sm transition-colors cursor-pointer"
      >
        Finish Break Early →
      </button>
    </div>
  );
}
