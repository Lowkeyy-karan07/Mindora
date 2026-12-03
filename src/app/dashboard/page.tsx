'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardData, Mood, Rating } from '@/types';

const MOOD_COLORS: Record<Mood, { badge: string; dot: string }> = {
  Anxious: {
    badge: 'bg-[#f472b6]/25 text-[#fce7f3] border-[#f472b6]/50',
    dot: '#f472b6',
  },
  Stressed: {
    badge: 'bg-[#fb923c]/25 text-[#ffedd5] border-[#fb923c]/50',
    dot: '#fb923c',
  },
  Sad: {
    badge: 'bg-[#6366f1]/30 text-[#e0e7ff] border-[#818cf8]/50',
    dot: '#818cf8',
  },
  Overwhelmed: {
    badge: 'bg-[#a855f7]/25 text-[#f3e8ff] border-[#c084fc]/50',
    dot: '#c084fc',
  },
  Okay: {
    badge: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/50',
    dot: '#34d399',
  },
};

const RATING_BADGES: Record<Rating, { label: string; color: string; icon: string }> = {
  yes: {
    label: 'Helpful',
    color: 'bg-emerald-500/25 text-emerald-100 border-emerald-400/50',
    icon: '🌿',
  },
  a_little: {
    label: 'A little',
    color: 'bg-[#fb923c]/25 text-[#ffedd5] border-[#fb923c]/50',
    icon: '🌤️',
  },
  no: {
    label: 'Not helpful',
    color: 'bg-white/15 text-[#e9d5ff] border-white/25',
    icon: '☁️',
  },
};

const JOURNEY_COORDS = [
  { x: 58, y: 128 },
  { x: 138, y: 74 },
  { x: 222, y: 118 },
  { x: 302, y: 66 },
  { x: 386, y: 116 },
  { x: 468, y: 64 },
  { x: 544, y: 92 },
];

function useCountUp(target: number) {
  const [value, setValue] = useState(target);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches || target <= 0) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const duration = 360;
    const start = performance.now();

    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      setValue(Math.round(target * progress));
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target]);

  return value;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState<string | null>(null);
  const [selectedJourneyIndex, setSelectedJourneyIndex] = useState<number>(0);

  useEffect(() => {
    let isCancelled = false;
    async function fetchInitialDashboard() {
      try {
        const res = await fetch('/api/dashboard');
        if (!res.ok) {
          throw new Error('Failed to load dashboard data');
        }
        const json = await res.json();
        if (!isCancelled) {
          setData(json);
        }
      } catch (err) {
        if (!isCancelled) {
          setError(err instanceof Error ? err.message : 'Could not load your history');
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    fetchInitialDashboard();
    return () => {
      isCancelled = true;
    };
  }, []);

  const handleDeleteAllData = async () => {
    try {
      setDeleting(true);
      const res = await fetch('/api/data', { method: 'DELETE' });
      if (!res.ok) {
        throw new Error('Failed to delete data');
      }
      setShowDeleteConfirm(false);
      setDeleteSuccessMessage('All your stored check-ins, sessions, and journal entries have been erased.');
      const refreshRes = await fetch('/api/dashboard');
      if (refreshRes.ok) {
        const json = await refreshRes.json();
        setData(json);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deletion failed');
    } finally {
      setDeleting(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      return date.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return isoString;
    }
  };

  const animCompleted = useCountUp(data?.stats.completedSessions ?? 0);
  const animMinutes = useCountUp(data?.stats.totalMinutesPracticed ?? 0);
  const animRate = useCountUp(data?.stats.completionRate ?? 0);
  const animCheckins = useCountUp(data?.recentCheckins.length ?? 0);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-9 h-9 border-3 border-[#f472b6] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#c4b5fd] font-medium">Loading your wellbeing history...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 dusk-card-deep rounded-3xl text-center space-y-4">
        <h2 className="text-xl font-bold text-[#f5f3ff]">Dashboard Unavailable</h2>
        <p className="text-sm text-[#c4b5fd]">{error || 'Could not load data'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-5 py-2.5 bg-gradient-to-r from-[#f472b6] to-[#fb923c] text-[#1e1b4b] rounded-full text-sm font-bold"
        >
          Try Again
        </button>
      </div>
    );
  }

  const { stats, recentCheckins, recentSessions } = data;
  const journeyNodes = recentCheckins.slice(0, 7).reverse();
  const activeNode = journeyNodes[selectedJourneyIndex] || journeyNodes[0];

  return (
    <div className="space-y-6 pb-8 animate-dusk-in">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-2 border-b border-white/15">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#f5f3ff]">
            Wellbeing Dashboard
          </h1>
          <p className="text-sm text-[#c4b5fd]">
            A quiet overview of your evening path and completed practices.
          </p>
        </div>

        <Link
          href="/"
          className="px-4 py-2.5 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] hover:brightness-105 text-[#1e1b4b] font-bold text-sm transition-all shadow-md"
        >
          + New Check-in
        </Link>
      </div>

      {process.env.NODE_ENV === 'production' && (
        <div
          role="note"
          className="p-3.5 rounded-2xl bg-[#fb923c]/20 border border-[#fb923c]/45 text-xs sm:text-sm text-[#ffedd5]"
        >
          Demo deployment: data is shared and may be reset. Don&apos;t enter personal information.
        </div>
      )}

      {deleteSuccessMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-300/45 text-emerald-100 text-sm flex items-center justify-between">
          <span>✓ {deleteSuccessMessage}</span>
          <button
            type="button"
            onClick={() => setDeleteSuccessMessage(null)}
            className="text-emerald-100 hover:text-white font-bold px-2"
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      {/* Stats Summary Cards with Count-up Numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-3xl dusk-card space-y-1">
          <span className="text-xs font-semibold text-[#c4b5fd] uppercase tracking-wider">
            Practices
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#f5f3ff] tabular-nums">
            {animCompleted}
          </div>
          <span className="text-[11px] text-[#c4b5fd]">completed sessions</span>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl dusk-card space-y-1">
          <span className="text-xs font-semibold text-[#c4b5fd] uppercase tracking-wider">
            Total Time
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#fbcfe8] tabular-nums">
            {animMinutes}m
          </div>
          <span className="text-[11px] text-[#c4b5fd]">mindful minutes</span>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl dusk-card space-y-1">
          <span className="text-xs font-semibold text-[#c4b5fd] uppercase tracking-wider">
            Completion Rate
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#fed7aa] tabular-nums">
            {animRate}%
          </div>
          <span className="text-[11px] text-[#c4b5fd]">sessions finished</span>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl dusk-card space-y-1">
          <span className="text-xs font-semibold text-[#c4b5fd] uppercase tracking-wider">
            Check-ins
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#c4b5fd] tabular-nums">
            {animCheckins}
          </div>
          <span className="text-[11px] text-[#c4b5fd]">total moods logged</span>
        </div>
      </div>

      {/* Dusk Journey Winding Path SVG Timeline */}
      <section aria-label="Journey timeline" className="dusk-card-deep rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#f5f3ff]">
              Your Evening Journey
            </h2>
            <p className="text-xs text-[#c4b5fd]">
              Tap any moon node along the trail to inspect that reflection.
            </p>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-[#fbcfe8]">
            Last {journeyNodes.length} check-ins
          </span>
        </div>

        {journeyNodes.length === 0 ? (
          <div className="p-6 rounded-2xl bg-indigo-950/50 border border-dashed border-white/20 text-center text-xs text-[#c4b5fd]">
            Start a check-in to illuminate your dusk journey trail.
          </div>
        ) : (
          <>
            <div className="rounded-2xl bg-indigo-950/60 border border-white/15 p-2 overflow-hidden">
              <svg viewBox="0 0 600 170" className="w-full h-36 sm:h-40" role="img" aria-label="Winding timeline of recent check-ins">
                <defs>
                  <linearGradient id="journeyPathGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="50%" stopColor="#f472b6" />
                    <stop offset="100%" stopColor="#fb923c" />
                  </linearGradient>
                </defs>
                {/* Silhouette horizon */}
                <path d="M0 142 L110 112 L230 135 L350 98 L475 128 L600 105 L600 170 L0 170 Z" fill="#1e1b4b" fillOpacity="0.6" />
                {/* Winding trail */}
                <path
                  d="M 58 128 C 95 72, 110 72, 138 74 C 175 78, 185 118, 222 118 C 258 118, 268 66, 302 66 C 340 66, 350 116, 386 116 C 425 116, 432 64, 468 64 C 504 64, 512 92, 544 92"
                  fill="none"
                  stroke="url(#journeyPathGrad)"
                  strokeWidth="3.5"
                  strokeDasharray="6 5"
                  strokeLinecap="round"
                />

                {journeyNodes.map((chk, idx) => {
                  const pt = JOURNEY_COORDS[idx] || JOURNEY_COORDS[JOURNEY_COORDS.length - 1];
                  const isActive = idx === selectedJourneyIndex;
                  const dotColor = MOOD_COLORS[chk.mood]?.dot || '#f472b6';
                  return (
                    <g
                      key={chk.id}
                      onClick={() => setSelectedJourneyIndex(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedJourneyIndex(idx);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`Inspect ${chk.mood} check-in from ${formatDate(chk.created_at)}`}
                      className="cursor-pointer focus:outline-none"
                    >
                      {isActive && <circle cx={pt.x} cy={pt.y} r="18" fill={dotColor} fillOpacity="0.28" />}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isActive ? 11 : 8}
                        fill={dotColor}
                        stroke="#f5f3ff"
                        strokeWidth={isActive ? 3 : 2}
                      />
                      <text
                        x={pt.x}
                        y={pt.y + 24}
                        textAnchor="middle"
                        fill="#e9d5ff"
                        fontSize="11"
                        fontWeight={isActive ? '700' : '500'}
                      >
                        {chk.mood}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeNode && (
              <div className="rounded-2xl bg-white/10 border border-white/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 animate-dusk-in">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                        MOOD_COLORS[activeNode.mood]?.badge || ''
                      }`}
                    >
                      {activeNode.mood}
                    </span>
                    <span className="text-xs text-[#c4b5fd]">{formatDate(activeNode.created_at)}</span>
                  </div>
                  <p className="text-sm text-[#f5f3ff]/90 italic">
                    {activeNode.note
                      ? `“${activeNode.note}”`
                      : 'Quiet check-in without a written note.'}
                  </p>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* Mood Distribution Breakdown */}
      <div className="p-5 rounded-3xl dusk-card space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#f5f3ff]">
          Mood History Distribution
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {(Object.keys(stats.moodCounts) as Mood[]).map((mood) => {
            const count = stats.moodCounts[mood] || 0;
            const colors = MOOD_COLORS[mood];
            return (
              <div
                key={mood}
                className={`p-3 rounded-2xl border ${colors.badge} flex flex-col items-center text-center`}
              >
                <span className="text-xs font-semibold">{mood}</span>
                <span className="text-xl font-bold mt-0.5 tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two Column Layout: Recent Check-ins & Practices & Feedback */}
      <div className="grid sm:grid-cols-2 gap-6">
        {/* Recent Check-ins */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-[#f5f3ff] flex items-center justify-between">
            <span>Recent Check-ins</span>
            <span className="text-xs font-normal text-[#c4b5fd]">
              {recentCheckins.length} recorded
            </span>
          </h2>

          {recentCheckins.length === 0 ? (
            <div className="p-6 rounded-2xl dusk-card border-dashed text-center text-[#c4b5fd] text-xs">
              No check-ins yet. Take your first one today!
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentCheckins.slice(0, 8).map((chk) => {
                const colors = MOOD_COLORS[chk.mood];
                return (
                  <div
                    key={chk.id}
                    className="p-3.5 rounded-2xl dusk-card space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${colors.badge}`}
                      >
                        {chk.mood}
                      </span>
                      <span className="text-[11px] text-[#c4b5fd]">
                        {formatDate(chk.created_at)}
                      </span>
                    </div>
                    {chk.note && (
                      <p className="text-xs text-[#e9d5ff] line-clamp-2 italic">
                        &ldquo;{chk.note}&rdquo;
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Activities & Feedback */}
        <div className="space-y-3">
          <h2 className="text-base font-bold text-[#f5f3ff] flex items-center justify-between">
            <span>Practices &amp; Feedback</span>
            <span className="text-xs font-normal text-[#c4b5fd]">
              {recentSessions.length} sessions
            </span>
          </h2>

          {recentSessions.length === 0 ? (
            <div className="p-6 rounded-2xl dusk-card border-dashed text-center text-[#c4b5fd] text-xs">
              No completed sessions yet. Start a recommended practice!
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentSessions.slice(0, 8).map((sess) => {
                const feedbackBadge = sess.feedback
                  ? RATING_BADGES[sess.feedback.rating]
                  : null;

                return (
                  <div key={sess.id} className="p-3.5 rounded-2xl dusk-card space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-sm text-[#f5f3ff]">
                        {sess.activity?.title || sess.activity_id}
                      </div>
                      <span className="text-[11px] text-[#c4b5fd]">
                        {formatDate(sess.completed_at || sess.started_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#c4b5fd] capitalize">
                        {sess.activity?.type || 'Practice'} ({sess.activity?.duration_minutes || 2}m)
                      </span>

                      {feedbackBadge ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-medium border text-[11px] ${feedbackBadge.color}`}
                        >
                          <span>{feedbackBadge.icon}</span>
                          <span>{feedbackBadge.label}</span>
                        </span>
                      ) : sess.completed ? (
                        <span className="text-[11px] text-[#e9d5ff] bg-white/10 border border-white/15 px-2 py-0.5 rounded-full">
                          Completed
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#ffedd5] bg-[#fb923c]/20 border border-[#fb923c]/40 px-2 py-0.5 rounded-full">
                          Incomplete
                        </span>
                      )}
                    </div>

                    {sess.journalEntry && (
                      <div className="mt-1.5 p-2.5 rounded-xl bg-indigo-950/60 border border-white/15 text-xs space-y-0.5">
                        <span className="text-[#c4b5fd] text-[10px] uppercase font-bold">
                          Journal Note
                        </span>
                        <p className="text-[#f5f3ff]/90 italic">
                          &ldquo;{sess.journalEntry.text}&rdquo;
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Privacy & Delete Data Section */}
      <div className="pt-6 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-0.5 text-xs text-[#c4b5fd]">
          <p className="font-semibold text-[#f5f3ff]">Privacy &amp; Data Control</p>
          <p>You can erase all your stored check-ins, sessions, and journal entries anytime.</p>
        </div>

        <button
          type="button"
          onClick={() => setShowDeleteConfirm(true)}
          className="px-4 py-2 text-xs font-semibold text-rose-100 hover:text-white bg-rose-500/20 hover:bg-rose-600 border border-rose-400/45 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 cursor-pointer"
        >
          Delete my data
        </button>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 bg-[#0d0a26]/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="dusk-card-deep rounded-3xl p-6 max-w-sm w-full space-y-4 border border-white/25">
            <h3 className="text-lg font-bold text-[#f5f3ff]">Erase all your data?</h3>
            <p className="text-sm text-[#c4b5fd] leading-relaxed">
              This will permanently delete all your check-ins, completed activities, feedback, and private journal entries from this device.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-full border border-white/25 bg-white/10 text-[#f5f3ff] font-medium text-sm hover:bg-white/20 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAllData}
                className="flex-1 py-2.5 px-4 rounded-full bg-rose-500 hover:bg-rose-600 text-white font-semibold text-sm disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Erasing...' : 'Delete Everything'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
