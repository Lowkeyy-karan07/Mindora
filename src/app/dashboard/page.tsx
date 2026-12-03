'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardData, Mood, Rating } from '@/types';

const MOOD_COLORS: Record<Mood, { badge: string; bar: string }> = {
  Anxious: {
    badge: 'bg-[#fde68a]/15 text-[#fde68a] border-[#fde68a]/40',
    bar: '#fde68a',
  },
  Stressed: {
    badge: 'bg-rose-400/15 text-rose-200 border-rose-400/40',
    bar: '#fca5a5',
  },
  Sad: {
    badge: 'bg-[#7aa2ff]/20 text-[#e8ecff] border-[#7aa2ff]/45',
    bar: '#7aa2ff',
  },
  Overwhelmed: {
    badge: 'bg-indigo-400/20 text-indigo-100 border-indigo-400/45',
    bar: '#a5b4fc',
  },
  Okay: {
    badge: 'bg-emerald-400/15 text-emerald-100 border-emerald-400/40',
    bar: '#6ee7b7',
  },
};

const RATING_BADGES: Record<Rating, { label: string; color: string; icon: string }> = {
  yes: {
    label: 'Helpful',
    color: 'bg-emerald-500/20 text-emerald-100 border-emerald-400/40',
    icon: '🌿',
  },
  a_little: {
    label: 'A little',
    color: 'bg-[#fde68a]/15 text-[#fde68a] border-[#fde68a]/40',
    icon: '🌤️',
  },
  no: {
    label: 'Not helpful',
    color: 'bg-[#1a2347] text-[#9aa6d1] border-[#2a3560]',
    icon: '☁️',
  },
};

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState<string | null>(null);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);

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
      setSelectedDayKey(null);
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

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-8 h-8 border-2 border-[#7aa2ff] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#9aa6d1] font-medium">Loading your wellbeing history...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 night-card rounded-3xl text-center space-y-4">
        <h2 className="text-xl font-bold text-[#e8ecff]">Dashboard Unavailable</h2>
        <p className="text-sm text-[#9aa6d1]">{error || 'Could not load data'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-5 py-2.5 bg-[#7aa2ff] text-[#0b1020] rounded-full text-sm font-bold"
        >
          Try Again
        </button>
      </div>
    );
  }

  const { stats, recentCheckins, recentSessions } = data;

  // Build 7-day weekly bar chart buckets ending today (streak-free)
  const dayBuckets = Array.from({ length: 7 }, (_, idx) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (6 - idx));
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString(undefined, { weekday: 'short' });
    const items = recentCheckins.filter((c) => (c.created_at || '').slice(0, 10) === key);
    return { key, label, items, count: items.length };
  });

  const maxBarCount = Math.max(...dayBuckets.map((b) => b.count), 1);
  const activeDay =
    dayBuckets.find((b) => b.key === selectedDayKey) ||
    [...dayBuckets].reverse().find((b) => b.count > 0) ||
    dayBuckets[dayBuckets.length - 1];

  return (
    <div className="space-y-7 pb-8 animate-night-in">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-3 border-b border-[#2a3560]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#e8ecff]">
            Wellbeing Dashboard
          </h1>
          <p className="text-sm text-[#9aa6d1]">
            A calm, pressure-free overview of your check-ins and rests.
          </p>
        </div>

        <Link
          href="/"
          className="px-4 py-2.5 rounded-full bg-[#7aa2ff] hover:bg-[#93b4ff] text-[#0b1020] font-bold text-sm transition-colors"
        >
          + New Check-in
        </Link>
      </div>

      {process.env.NODE_ENV === 'production' && (
        <div
          role="note"
          className="p-3.5 rounded-2xl bg-[#151c36] border border-[#fde68a]/35 text-xs sm:text-sm text-[#fde68a]"
        >
          Demo deployment: data is shared and may be reset. Don&apos;t enter personal information.
        </div>
      )}

      {deleteSuccessMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-100 text-sm flex items-center justify-between">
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

      {/* Streak-free Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-3xl night-card space-y-1">
          <span className="text-xs font-semibold text-[#9aa6d1] uppercase tracking-wider">
            Practices
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#e8ecff] tabular-nums">
            {stats.completedSessions}
          </div>
          <span className="text-[11px] text-[#9aa6d1]">completed sessions</span>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl night-card space-y-1">
          <span className="text-xs font-semibold text-[#9aa6d1] uppercase tracking-wider">
            Total Time
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#fde68a] tabular-nums">
            {stats.totalMinutesPracticed}m
          </div>
          <span className="text-[11px] text-[#9aa6d1]">mindful minutes</span>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl night-card space-y-1">
          <span className="text-xs font-semibold text-[#9aa6d1] uppercase tracking-wider">
            Completion Rate
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#7aa2ff] tabular-nums">
            {stats.completionRate}%
          </div>
          <span className="text-[11px] text-[#9aa6d1]">sessions finished</span>
        </div>

        <div className="p-4 sm:p-5 rounded-3xl night-card space-y-1">
          <span className="text-xs font-semibold text-[#9aa6d1] uppercase tracking-wider">
            Check-ins
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#e8ecff] tabular-nums">
            {recentCheckins.length}
          </div>
          <span className="text-[11px] text-[#9aa6d1]">total moods logged</span>
        </div>
      </div>

      {/* Weekly Bar Chart (Tap a bar to see that day's check-in) */}
      <section aria-label="Weekly reflection chart" className="night-card rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#e8ecff]">
              This Week&apos;s Nights
            </h2>
            <p className="text-xs text-[#9aa6d1]">
              Tap any day bar to look back — take pauses at your own pace.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-32 pt-3 px-2 rounded-2xl bg-[#0b1020]/70 border border-[#2a3560]">
          {dayBuckets.map((day) => {
            const isSelected = activeDay?.key === day.key;
            const heightPct = day.count > 0 ? Math.max(Math.round((day.count / maxBarCount) * 85), 22) : 10;
            const leadMood = day.items[0]?.mood;
            const barColor = leadMood ? MOOD_COLORS[leadMood].bar : '#2a3560';

            return (
              <button
                key={day.key}
                type="button"
                onClick={() => setSelectedDayKey(day.key)}
                aria-label={`${day.label}: ${day.count} check-ins`}
                className={`flex flex-col items-center justify-end gap-1.5 h-full pb-2 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff] cursor-pointer ${
                  isSelected ? 'bg-[#1a2347]/70' : 'hover:bg-[#151c36]/50'
                }`}
              >
                <div className="w-full flex justify-center items-end flex-1">
                  <div
                    className={`w-5 sm:w-6 rounded-t-full transition-all duration-300 motion-reduce:transition-none ${
                      isSelected ? 'ring-2 ring-[#e8ecff]' : ''
                    }`}
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
                <span className={`text-[11px] font-medium ${isSelected ? 'text-[#fde68a]' : 'text-[#9aa6d1]'}`}>
                  {day.label}
                </span>
              </button>
            );
          })}
        </div>

        {activeDay && (
          <div className="rounded-2xl bg-[#0b1020]/75 border border-[#2a3560] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#9aa6d1]">
              <span className="font-semibold text-[#e8ecff]">{activeDay.label} ({activeDay.key})</span>
              <span>{activeDay.count} logged</span>
            </div>
            {activeDay.items.length === 0 ? (
              <p className="text-xs text-[#9aa6d1] italic">A quiet day without logged check-ins.</p>
            ) : (
              <div className="space-y-2">
                {activeDay.items.map((item) => (
                  <div key={item.id} className="flex flex-col gap-1">
                    <span
                      className={`self-start text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                        MOOD_COLORS[item.mood]?.badge || ''
                      }`}
                    >
                      {item.mood}
                    </span>
                    {item.note && (
                      <p className="text-xs text-[#e8ecff]/90 italic">&ldquo;{item.note}&rdquo;</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mood History Distribution */}
      <div className="p-5 rounded-3xl night-card space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#e8ecff]">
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

      {/* Recent Check-ins & Practices & Feedback */}
      <div className="grid sm:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="text-base font-bold text-[#e8ecff] flex items-center justify-between">
            <span>Recent Check-ins</span>
            <span className="text-xs font-normal text-[#9aa6d1]">
              {recentCheckins.length} recorded
            </span>
          </h2>

          {recentCheckins.length === 0 ? (
            <div className="p-6 rounded-2xl night-card border-dashed text-center text-[#9aa6d1] text-xs">
              No check-ins yet. Take your first one today!
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentCheckins.slice(0, 8).map((chk) => {
                const colors = MOOD_COLORS[chk.mood];
                return (
                  <div key={chk.id} className="p-3.5 rounded-2xl night-card space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${colors.badge}`}
                      >
                        {chk.mood}
                      </span>
                      <span className="text-[11px] text-[#9aa6d1]">
                        {formatDate(chk.created_at)}
                      </span>
                    </div>
                    {chk.note && (
                      <p className="text-xs text-[#e8ecff]/85 line-clamp-2 italic">
                        &ldquo;{chk.note}&rdquo;
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <h2 className="text-base font-bold text-[#e8ecff] flex items-center justify-between">
            <span>Practices &amp; Feedback</span>
            <span className="text-xs font-normal text-[#9aa6d1]">
              {recentSessions.length} sessions
            </span>
          </h2>

          {recentSessions.length === 0 ? (
            <div className="p-6 rounded-2xl night-card border-dashed text-center text-[#9aa6d1] text-xs">
              No completed sessions yet. Start a recommended practice!
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentSessions.slice(0, 8).map((sess) => {
                const feedbackBadge = sess.feedback
                  ? RATING_BADGES[sess.feedback.rating]
                  : null;

                return (
                  <div key={sess.id} className="p-3.5 rounded-2xl night-card space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold text-sm text-[#e8ecff]">
                        {sess.activity?.title || sess.activity_id}
                      </div>
                      <span className="text-[11px] text-[#9aa6d1]">
                        {formatDate(sess.completed_at || sess.started_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#9aa6d1] capitalize">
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
                        <span className="text-[11px] text-[#e8ecff] bg-[#1a2347] border border-[#2a3560] px-2 py-0.5 rounded-full">
                          Completed
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#fde68a] bg-[#fde68a]/15 border border-[#fde68a]/40 px-2 py-0.5 rounded-full">
                          Incomplete
                        </span>
                      )}
                    </div>

                    {sess.journalEntry && (
                      <div className="mt-1.5 p-2.5 rounded-xl bg-[#0b1020]/75 border border-[#2a3560] text-xs space-y-0.5">
                        <span className="text-[#9aa6d1] text-[10px] uppercase font-bold">
                          Journal Note
                        </span>
                        <p className="text-[#e8ecff]/90 italic">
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
      <div className="pt-6 border-t border-[#2a3560] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-0.5 text-xs text-[#9aa6d1]">
          <p className="font-semibold text-[#e8ecff]">Privacy &amp; Data Control</p>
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
        <div className="fixed inset-0 z-50 bg-[#050814]/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="night-card rounded-3xl p-6 max-w-sm w-full space-y-4">
            <h3 className="text-lg font-bold text-[#e8ecff]">Erase all your data?</h3>
            <p className="text-sm text-[#9aa6d1] leading-relaxed">
              This will permanently delete all your check-ins, completed activities, feedback, and private journal entries from this device.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-full border border-[#2a3560] bg-[#0b1020] text-[#e8ecff] font-medium text-sm hover:bg-[#1a2347] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAllData}
                className="flex-1 py-2.5 px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm disabled:opacity-50 cursor-pointer"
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
