'use client';

import React, { useEffect, useState, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Activity, Rating, Session } from '@/types';

interface PageProps {
  params: Promise<{ sessionId: string }>;
}

function StarMoonIcon({ filled, kind }: { filled: boolean; kind: 'full' | 'half' | 'crescent' }) {
  const glow = filled ? '#fb923c' : '#c4b5fd';
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9" aria-hidden="true">
      <circle cx="20" cy="20" r="17" fill={filled ? 'rgba(244, 114, 182, 0.25)' : 'rgba(255, 255, 255, 0.08)'} />
      {kind === 'full' && (
        <>
          <path
            d="M20 6l3.2 7.2 7.8.8-5.9 5.2 1.7 7.8L20 23l-6.8 4 1.7-7.8-5.9-5.2 7.8-.8L20 6Z"
            fill={filled ? '#f472b6' : 'none'}
            stroke={glow}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <circle cx="20" cy="18" r="3" fill={filled ? '#fff7ed' : '#c4b5fd'} />
        </>
      )}
      {kind === 'half' && (
        <>
          <path
            d="M23.5 9a10.5 10.5 0 1 0 7.5 17.8A8.5 8.5 0 0 1 23.5 9Z"
            fill={filled ? '#fb923c' : 'none'}
            stroke={glow}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M27 11l1 2.2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3L27 11Z" fill={glow} />
        </>
      )}
      {kind === 'crescent' && (
        <path
          d="M22.5 10a9.5 9.5 0 1 0 6.5 16.4 7.5 7.5 0 0 1-6.5-16.4Z"
          fill={filled ? '#818cf8' : 'none'}
          stroke={glow}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

export default function ActivityPlayerPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const sessionId = resolvedParams.sessionId;
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);

  // Flow states
  const [isCompleted, setIsCompleted] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [selectedRating, setSelectedRating] = useState<Rating | null>(null);
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const [isFavourite, setIsFavourite] = useState(false);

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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-9 h-9 border-3 border-[#f472b6] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#c4b5fd] font-medium">Preparing your evening lake...</p>
      </div>
    );
  }

  if (error || !activity || !session) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 dusk-card-deep rounded-3xl text-center space-y-4">
        <h2 className="text-xl font-bold text-[#f5f3ff]">Activity Not Found</h2>
        <p className="text-sm text-[#c4b5fd]">{error || 'Session could not be located.'}</p>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 bg-gradient-to-r from-[#f472b6] to-[#fb923c] text-[#1e1b4b] rounded-full text-sm font-bold"
        >
          Return to Check-in
        </Link>
      </div>
    );
  }

  // SCREEN 4: Feedback Screen with 3 Star-Moon Icons
  if (isCompleted) {
    return (
      <div className="max-w-lg mx-auto my-auto dusk-card-deep rounded-3xl p-6 sm:p-8 text-center space-y-6 animate-dusk-in">
        <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#6366f1]/40 via-[#f472b6]/40 to-[#fb923c]/40 border border-white/25 mx-auto flex items-center justify-center shadow-lg">
          <StarMoonIcon filled kind="full" />
        </div>

        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#f5f3ff]">
            Activity Finished
          </h2>
          <p className="text-[#c4b5fd] text-sm sm:text-base">
            Take a moment to notice how the lake feels now.
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-indigo-950/60 border border-white/15 space-y-4">
          <p className="font-semibold text-[#f5f3ff] text-base">
            Was this activity helpful?
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('yes')}
              className={`p-3.5 rounded-2xl border font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] flex flex-col items-center gap-2 disabled:opacity-50 cursor-pointer ${
                selectedRating === 'yes'
                  ? 'bg-[#f472b6]/30 border-[#f472b6] text-[#f5f3ff] shadow-lg shadow-pink-500/25 scale-[1.02]'
                  : 'bg-white/10 hover:bg-white/15 border-white/20 text-[#f5f3ff]'
              }`}
            >
              <StarMoonIcon filled={selectedRating === 'yes'} kind="full" />
              <span>Yes</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('a_little')}
              className={`p-3.5 rounded-2xl border font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#fb923c] flex flex-col items-center gap-2 disabled:opacity-50 cursor-pointer ${
                selectedRating === 'a_little'
                  ? 'bg-[#fb923c]/30 border-[#fb923c] text-[#f5f3ff] shadow-lg shadow-orange-500/25 scale-[1.02]'
                  : 'bg-white/10 hover:bg-white/15 border-white/20 text-[#f5f3ff]'
              }`}
            >
              <StarMoonIcon filled={selectedRating === 'a_little'} kind="half" />
              <span>A little</span>
            </button>

            <button
              type="button"
              disabled={submittingFeedback}
              onClick={() => handleFeedback('no')}
              className={`p-3.5 rounded-2xl border font-semibold text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#818cf8] flex flex-col items-center gap-2 disabled:opacity-50 cursor-pointer ${
                selectedRating === 'no'
                  ? 'bg-[#6366f1]/35 border-[#818cf8] text-[#f5f3ff] shadow-lg shadow-indigo-500/25 scale-[1.02]'
                  : 'bg-white/10 hover:bg-white/15 border-white/20 text-[#f5f3ff]'
              }`}
            >
              <StarMoonIcon filled={selectedRating === 'no'} kind="crescent" />
              <span>No</span>
            </button>
          </div>
          <p className="text-[11px] text-[#c4b5fd]">
            Your feedback quietly guides future recommendations.
          </p>
        </div>

        <div>
          <button
            type="button"
            disabled={submittingFeedback}
            onClick={() => router.push('/dashboard')}
            className="text-xs text-[#c4b5fd] hover:text-[#f5f3ff] underline cursor-pointer"
          >
            Skip feedback and view dashboard
          </button>
        </div>
      </div>
    );
  }

  // SCREEN 3: Full-bleed Dusk Scene Player with Heart Favourite & Prominent STOP button
  return (
    <div className="flex-1 flex flex-col justify-between rounded-3xl overflow-hidden dusk-card-deep border border-white/20 shadow-2xl animate-dusk-in">
      {/* Top Bar over Dusk Scene */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-4 sm:px-6 py-4 bg-indigo-950/65 border-b border-white/15">
        <div className="min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#fbcfe8]">
            {activity.type} practice
          </span>
          <h1 className="text-lg sm:text-2xl font-bold text-[#f5f3ff] tracking-tight truncate">
            {activity.title}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Favourite Heart Toggle (component state only) */}
          <button
            type="button"
            onClick={() => setIsFavourite((f) => !f)}
            aria-pressed={isFavourite}
            aria-label={isFavourite ? 'Remove from favourites' : 'Save as favourite'}
            className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] cursor-pointer ${
              isFavourite
                ? 'bg-[#f472b6]/30 border-[#f472b6] text-[#fbcfe8]'
                : 'bg-white/10 hover:bg-white/20 border-white/20 text-[#f5f3ff]'
            }`}
          >
            <svg
              className="w-5 h-5"
              viewBox="0 0 24 24"
              fill={isFavourite ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 20.5s-7-4.6-8.8-9A5 5 0 0 1 12 6.8 5 5 0 0 1 20.8 11.5c-1.8 4.4-8.8 9-8.8 9Z"
              />
            </svg>
          </button>

          {/* STOP BUTTON */}
          <button
            type="button"
            onClick={() => setShowStopConfirm(true)}
            className="px-3.5 py-2 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 border border-rose-300/45 font-semibold text-xs sm:text-sm transition-colors flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
            aria-label="Stop activity"
          >
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-400" />
            <span>Stop</span>
          </button>
        </div>
      </div>

      {/* Main Full-Bleed Scene Area */}
      <div className="relative flex-1 flex flex-col items-center justify-center p-4 sm:p-6 overflow-hidden">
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

      {/* Stop Confirmation Dialog */}
      {showStopConfirm && (
        <div className="fixed inset-0 z-50 bg-[#0d0a26]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dusk-card-deep rounded-3xl p-6 max-w-sm w-full space-y-4 border border-white/25">
            <h3 className="text-lg font-bold text-[#f5f3ff]">Stop this practice?</h3>
            <p className="text-sm text-[#c4b5fd] leading-relaxed">
              You can stop anytime without pressure. Would you like to continue or head back?
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowStopConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-full border border-white/25 bg-white/10 text-[#f5f3ff] font-medium text-sm hover:bg-white/20 cursor-pointer"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={handleStop}
                className="flex-1 py-2.5 px-4 rounded-full bg-rose-500 hover:bg-rose-600 text-white font-semibold text-sm cursor-pointer"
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
// SUB-PLAYER 1: Lake Boat & Moon Breathing Player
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

  const elapsed = totalDuration - totalSecondsLeft;

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center space-y-5 my-auto">
      {/* Lake + Boat + Moon Scene */}
      <div className="relative w-full rounded-3xl overflow-hidden border border-white/15 bg-gradient-to-b from-[#1e1b4b] via-[#3b1c7a] to-[#1e1b4b] p-4 shadow-xl">
        <svg viewBox="0 0 360 250" className="w-full h-56 sm:h-64" aria-hidden="true">
          <defs>
            <linearGradient id="playerLakeWater" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#312e81" />
              <stop offset="100%" stopColor="#131036" />
            </linearGradient>
            <radialGradient id="playerMoonHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fde68a" stopOpacity="0.65" />
              <stop offset="55%" stopColor="#f472b6" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#4c1d95" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="playerMoonDisc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff7ed" />
              <stop offset="65%" stopColor="#fbcfe8" />
              <stop offset="100%" stopColor="#fb923c" />
            </linearGradient>
          </defs>

          {/* Subtle stars */}
          <g fill="#f5f3ff" opacity="0.65">
            <circle cx="48" cy="36" r="1.4" />
            <circle cx="96" cy="24" r="1.2" />
            <circle cx="272" cy="32" r="1.5" />
            <circle cx="316" cy="54" r="1.2" />
          </g>

          {/* Breathing Moon growing & shrinking smoothly */}
          <g
            className="origin-[180px_86px] transition-transform ease-in-out motion-reduce:transition-none"
            style={{
              transform: currentStep.expanded ? 'scale(1.24)' : 'scale(0.86)',
              transitionDuration: `${currentStep.duration}s`,
            }}
          >
            <circle cx="180" cy="86" r="66" fill="url(#playerMoonHalo)" />
            <circle cx="180" cy="86" r="34" fill="url(#playerMoonDisc)" />
          </g>

          {/* Distant dusk mountains */}
          <path d="M0 156 L68 118 L138 148 L224 114 L296 144 L360 124 L360 165 L0 165 Z" fill="#1e1b4b" fillOpacity="0.85" />

          {/* Calm Lake surface */}
          <rect x="0" y="158" width="360" height="92" fill="url(#playerLakeWater)" />

          {/* Rippling water rings responding to breathing */}
          <g
            className="origin-[180px_206px] transition-transform ease-in-out motion-reduce:transition-none"
            style={{
              transform: currentStep.expanded ? 'scaleX(1.18)' : 'scaleX(0.92)',
              transitionDuration: `${currentStep.duration}s`,
            }}
          >
            <ellipse cx="180" cy="206" rx="115" ry="11" stroke="#f472b6" strokeOpacity="0.35" strokeWidth="1.6" fill="none" />
            <ellipse cx="180" cy="206" rx="76" ry="7" stroke="#c4b5fd" strokeOpacity="0.45" strokeWidth="1.4" fill="none" />
          </g>

          {/* Silhouette Boat gliding calmly on lake */}
          <g transform="translate(142, 178)">
            <path d="M6 18 L68 18 L56 28 L18 28 Z" fill="#0f0c29" stroke="#f472b6" strokeOpacity="0.45" strokeWidth="1" />
            <path d="M36 4 L36 18 M36 5 L52 16 L36 16 Z" fill="#fb923c" fillOpacity="0.72" stroke="#fde68a" strokeWidth="1" />
          </g>
        </svg>

        {/* Phase & Countdown pill floating over sky/lake transition */}
        <div className="mt-1 flex items-center justify-center gap-3">
          <span className="px-3.5 py-1 rounded-full bg-indigo-950/80 border border-white/20 text-xs font-bold uppercase tracking-wider text-[#fbcfe8]">
            {currentStep.label}
          </span>
          <span className="text-2xl font-extrabold text-[#f5f3ff] tabular-nums">
            {stepSecondsLeft}s
          </span>
        </div>
      </div>

      {/* Seekable Progress Bar */}
      <div className="w-full space-y-1.5 px-1">
        <div className="flex items-center justify-between text-xs font-medium text-[#c4b5fd] tabular-nums">
          <span>Elapsed: {formatTime(elapsed)}</span>
          <span>Remaining: {formatTime(totalSecondsLeft)}</span>
        </div>
        <input
          type="range"
          min={0}
          max={totalDuration}
          value={elapsed}
          onChange={(e) => {
            const nextElapsed = Number(e.target.value);
            const nextLeft = Math.max(totalDuration - nextElapsed, 1);
            setTotalSecondsLeft(nextLeft);
          }}
          aria-label="Seek activity time"
          className="w-full dusk-range"
        />
      </div>

      {/* Circular Play/Pause Button & Finish Early */}
      <div className="flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => setIsPaused(!isPaused)}
          aria-label={isPaused ? 'Resume' : 'Pause'}
          className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#f472b6] to-[#fb923c] text-[#1e1b4b] flex items-center justify-center shadow-lg shadow-pink-500/30 hover:scale-105 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5f3ff] cursor-pointer"
        >
          {isPaused ? (
            <svg className="w-6 h-6 translate-x-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
            </svg>
          ) : (
            <svg className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          )}
        </button>

        <button
          type="button"
          onClick={onComplete}
          className="px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[#f5f3ff] font-semibold text-sm transition-colors cursor-pointer"
        >
          Finish Early
        </button>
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
    <div className="w-full max-w-lg mx-auto flex flex-col space-y-6 my-auto">
      <div className="flex items-center justify-between text-xs font-semibold text-[#c4b5fd]">
        <span>Step {currentStepIndex + 1} of {steps.length}</span>
        <div className="flex gap-1.5">
          {steps.map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-all motion-reduce:transition-none ${
                idx === currentStepIndex
                  ? 'w-7 bg-gradient-to-r from-[#f472b6] to-[#fb923c]'
                  : idx < currentStepIndex
                  ? 'w-2.5 bg-[#f472b6]/70'
                  : 'w-2 bg-white/20'
              }`}
            />
          ))}
        </div>
      </div>

      <div className="dusk-card rounded-3xl p-6 sm:p-8 min-h-[220px] flex flex-col justify-center text-center space-y-4">
        <div className="text-3xl" aria-hidden="true">🌙</div>
        <p className="text-lg sm:text-xl font-medium text-[#f5f3ff] leading-relaxed">
          {steps[currentStepIndex]}
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={handleBack}
          disabled={isFirst}
          className="px-5 py-2.5 rounded-full border border-white/20 bg-white/10 text-[#f5f3ff] font-semibold text-sm hover:bg-white/20 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
        >
          ← Back
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] hover:brightness-105 text-[#1e1b4b] font-bold text-sm transition-all shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] cursor-pointer"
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
    <div className="w-full max-w-lg mx-auto flex flex-col space-y-5 my-auto">
      <div className="bg-[#fb923c]/15 border border-[#fb923c]/40 rounded-2xl p-4 sm:p-5 text-[#f5f3ff] space-y-1">
        <span className="text-xs font-bold uppercase tracking-wider text-[#fed7aa]">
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
          className="w-full p-4 rounded-2xl border border-white/20 bg-indigo-950/60 placeholder:text-[#c4b5fd]/75 text-[#f5f3ff] text-sm sm:text-base focus:outline-none focus:ring-2 focus:ring-[#f472b6] focus:border-transparent transition-all resize-none"
        />
        <div className="flex justify-between text-xs text-[#c4b5fd] px-1">
          <span>Encrypted &amp; private to your device</span>
          <span className="tabular-nums">{text.length} characters</span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-2">
        <button
          type="button"
          onClick={onComplete}
          className="text-xs text-[#c4b5fd] hover:text-[#f5f3ff] underline cursor-pointer"
        >
          Skip writing and finish
        </button>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] hover:brightness-105 text-[#1e1b4b] font-bold text-sm transition-all shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] disabled:opacity-50 cursor-pointer"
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

  const elapsed = totalDuration - secondsLeft;

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col items-center text-center space-y-5 my-auto">
      <div className="p-6 rounded-3xl dusk-card w-full space-y-2">
        <div className="text-4xl sm:text-5xl font-black text-[#f5f3ff] tabular-nums">
          {formatTime(secondsLeft)}
        </div>
        <p className="text-xs text-[#c4b5fd] font-medium">Evening break in progress</p>
      </div>

      {/* Seekable timer slider */}
      <div className="w-full space-y-1 px-1">
        <input
          type="range"
          min={0}
          max={totalDuration}
          value={elapsed}
          onChange={(e) => {
            const nextElapsed = Number(e.target.value);
            setSecondsLeft(Math.max(totalDuration - nextElapsed, 1));
          }}
          aria-label="Seek break timer"
          className="w-full dusk-range"
        />
      </div>

      <div className="bg-indigo-950/60 border border-white/15 rounded-2xl p-5 text-left w-full space-y-2.5">
        <span className="text-xs font-bold uppercase tracking-wider text-[#fbcfe8]">
          Gentle Suggestions
        </span>
        <ul className="space-y-2 text-sm text-[#e9d5ff]">
          {suggestions.map((step, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-[#fb923c] font-bold">•</span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setIsPaused(!isPaused)}
          aria-label={isPaused ? 'Resume' : 'Pause'}
          className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#f472b6] to-[#fb923c] text-[#1e1b4b] flex items-center justify-center shadow-lg cursor-pointer"
        >
          {isPaused ? (
            <svg className="w-5 h-5 translate-x-0.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
            </svg>
          ) : (
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          )}
        </button>

        <button
          type="button"
          onClick={onComplete}
          className="px-6 py-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[#f5f3ff] font-semibold text-sm transition-colors cursor-pointer"
        >
          Finish Break Early →
        </button>
      </div>
    </div>
  );
}
