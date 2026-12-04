'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardData, Mood, Rating } from '@/types';
import { RemindersBanner } from '@/components/RemindersBanner';
import { HumanSupportCard } from '@/components/HumanSupportCard';

const MOOD_COLORS: Record<
  Mood,
  { badge: string; dot: string; ring: string }
> = {
  Anxious: {
    badge: 'bg-amber-400/15 text-amber-200 border-amber-300/35',
    dot: 'bg-amber-300',
    ring: 'ring-amber-300',
  },
  Stressed: {
    badge: 'bg-violet-400/15 text-violet-200 border-violet-300/35',
    dot: 'bg-violet-300',
    ring: 'ring-violet-300',
  },
  Sad: {
    badge: 'bg-sky-400/15 text-sky-200 border-sky-300/35',
    dot: 'bg-sky-300',
    ring: 'ring-sky-300',
  },
  Overwhelmed: {
    badge: 'bg-[#6ee7b7]/15 text-[#6ee7b7] border-[#6ee7b7]/40',
    dot: 'bg-[#6ee7b7]',
    ring: 'ring-[#6ee7b7]',
  },
  Okay: {
    badge: 'bg-[#a3e635]/15 text-[#a3e635] border-[#a3e635]/40',
    dot: 'bg-[#a3e635]',
    ring: 'ring-[#a3e635]',
  },
};

const RATING_BADGES: Record<Rating, { label: string; color: string; icon: string }> = {
  yes: {
    label: 'Helpful',
    color: 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/45',
    icon: '🌿',
  },
  a_little: {
    label: 'A little',
    color: 'bg-amber-400/20 text-amber-200 border-amber-300/40',
    icon: '🌤️',
  },
  no: {
    label: 'Not helpful',
    color: 'bg-white/10 text-[#a7c4b8] border-white/20',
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
  const [selectedStripCheckinId, setSelectedStripCheckinId] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    async function fetchInitialDashboard() {
      try {
        const res = await fetch('/api/dashboard');
        if (!res.ok) {
          throw new Error('Failed to load dashboard data');
        }
        const json = (await res.json()) as DashboardData;
        if (!isCancelled) {
          setData(json);
          if (json.recentCheckins && json.recentCheckins.length > 0) {
            setSelectedStripCheckinId(json.recentCheckins[0].id);
          }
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
      try {
        sessionStorage.removeItem('mindora_active_plan');
        sessionStorage.removeItem('mindora_notified_reminder_ids');
      } catch {
        // ignore storage restrictions
      }
      setShowDeleteConfirm(false);
      setSelectedStripCheckinId(null);
      setDeleteSuccessMessage(
        'All your stored check-ins, sessions, and journal entries have been erased.'
      );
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
        <div className="w-9 h-9 border-3 border-[#6ee7b7] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#a7c4b8] font-medium">Loading your wellbeing history...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 forest-glass text-center space-y-4">
        <h2 className="text-xl font-extrabold text-[#ecfdf5]">Dashboard Unavailable</h2>
        <p className="text-sm text-[#a7c4b8]">{error || 'Could not load data'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-5 py-2.5 bg-[#a3e635] text-[#0b2a22] rounded-full text-sm font-bold hover:bg-[#bef264]"
        >
          Try Again
        </button>
      </div>
    );
  }

  const { stats, recentCheckins, recentSessions } = data;
  const last7Checkins = recentCheckins.slice(0, 7);
  const selectedStripCheckin =
    last7Checkins.find((c) => c.id === selectedStripCheckinId) || last7Checkins[0] || null;

  // Completion ring math
  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedRate = Math.max(0, Math.min(100, stats.completionRate || 0));
  const ringDashOffset = ringCircumference * (1 - clampedRate / 100);

  return (
    <div className="space-y-7 pb-10 mindora-page-enter">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-3 border-b border-white/15">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ecfdf5]">
            Wellbeing Dashboard
          </h1>
          <p className="text-sm text-[#a7c4b8]">
            A quiet overview of your recent practices and check-in history.
          </p>
        </div>

        <Link
          href="/"
          className="px-5 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] font-extrabold text-sm transition-colors shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
        >
          + New Check-in
        </Link>
      </div>

      {process.env.NODE_ENV === 'production' && (
        <div
          role="note"
          className="p-4 rounded-[22px] bg-amber-400/15 border border-amber-300/35 text-xs sm:text-sm text-amber-100"
        >
          Storage notice: history is isolated to your browser session cookie in local server storage and may reset on ephemeral hosts. Avoid entering sensitive personal information.
        </div>
      )}

      {deleteSuccessMessage && (
        <div
          role="status"
          className="p-4 rounded-[22px] bg-[#6ee7b7]/15 border border-[#6ee7b7]/40 text-[#ecfdf5] text-sm flex items-center justify-between gap-2"
        >
          <span>✓ {deleteSuccessMessage}</span>
          <button
            type="button"
            onClick={() => setDeleteSuccessMessage(null)}
            aria-label="Dismiss notice"
            className="text-[#6ee7b7] hover:text-[#ecfdf5] font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Featured Completion Ring + Key Stats */}
      <div className="grid sm:grid-cols-4 gap-3.5 sm:gap-4">
        {/* Completion Ring Card */}
        <div className="forest-glass-strong p-5 flex items-center gap-4 sm:col-span-2">
          <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100" aria-hidden="true">
              <circle
                cx="50"
                cy="50"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="9"
              />
              <circle
                cx="50"
                cy="50"
                r={ringRadius}
                fill="none"
                stroke="#a3e635"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-all duration-500 motion-reduce:transition-none"
              />
            </svg>
            <div className="absolute text-xl font-black text-[#ecfdf5] tabular-nums">
              {stats.completionRate}%
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-bold text-[#6ee7b7] uppercase tracking-wider">
              Completion Rate
            </span>
            <div className="text-xl sm:text-2xl font-extrabold text-[#ecfdf5]">
              {stats.completedSessions}{' '}
              <span className="text-sm font-semibold text-[#a7c4b8]">completed sessions</span>
            </div>
            <p className="text-xs text-[#a7c4b8]">
              {stats.totalSessions} total started • sessions finished
            </p>
          </div>
        </div>

        {/* Mindful Minutes */}
        <div className="forest-glass p-5 flex flex-col justify-center space-y-1">
          <span className="text-xs font-bold text-[#a7c4b8] uppercase tracking-wider">
            Total Time
          </span>
          <div className="text-3xl font-black text-[#6ee7b7] tabular-nums">
            {stats.totalMinutesPracticed}m
          </div>
          <span className="text-xs text-[#a7c4b8]">mindful minutes</span>
        </div>

        {/* Check-ins Logged */}
        <div className="forest-glass p-5 flex flex-col justify-center space-y-1">
          <span className="text-xs font-bold text-[#a7c4b8] uppercase tracking-wider">
            Check-ins
          </span>
          <div className="text-3xl font-black text-[#a3e635] tabular-nums">
            {recentCheckins.length}
          </div>
          <span className="text-xs text-[#a7c4b8]">total moods logged</span>
        </div>
      </div>

      {/* Last 7 Check-ins Coloured Dot Mood Strip (Tap a dot to reveal note) */}
      <section aria-label="Last 7 check-ins mood strip" className="forest-glass p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-[#ecfdf5]">
              Recent Mood Strip (Last 7 Check-ins)
            </h2>
            <p className="text-xs text-[#a7c4b8]">
              Tap any coloured dot to inspect that check-in&apos;s note.
            </p>
          </div>
        </div>

        {last7Checkins.length === 0 ? (
          <p className="text-xs text-[#a7c4b8] italic">
            Log a check-in to start your 7-dot mood strip.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-3 flex-wrap" role="group" aria-label="Mood check-in dots">
              {last7Checkins.map((chk) => {
                const colors = MOOD_COLORS[chk.mood];
                const isSelected = selectedStripCheckin?.id === chk.id;
                return (
                  <button
                    key={chk.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${chk.mood} check-in on ${formatDate(chk.created_at)}`}
                    onClick={() => setSelectedStripCheckinId(chk.id)}
                    className={`group flex flex-col items-center gap-1.5 p-2 rounded-2xl transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] ${
                      isSelected
                        ? 'bg-white/12 ring-2 ring-[#a3e635]/70'
                        : 'hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full transition-transform motion-reduce:transform-none ${colors.dot} ${
                        isSelected ? 'scale-125 ring-4 ring-white/20' : 'group-hover:scale-110'
                      }`}
                    />
                    <span className="text-[10px] font-semibold text-[#a7c4b8]">
                      {chk.mood.slice(0, 4)}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedStripCheckin && (
              <div className="p-4 rounded-[20px] bg-[#071f19]/60 border border-white/15 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${
                      MOOD_COLORS[selectedStripCheckin.mood].badge
                    }`}
                  >
                    {selectedStripCheckin.mood}
                  </span>
                  <span className="text-xs text-[#a7c4b8]">
                    {formatDate(selectedStripCheckin.created_at)}
                  </span>
                </div>
                <p className="text-sm text-[#ecfdf5] italic">
                  {selectedStripCheckin.note
                    ? `“${selectedStripCheckin.note}”`
                    : 'No written note for this check-in.'}
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mood Distribution Breakdown */}
      <div className="forest-glass p-5 sm:p-6 space-y-3.5">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#ecfdf5]">
          Mood History Distribution
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {(Object.keys(stats.moodCounts) as Mood[]).map((mood) => {
            const count = stats.moodCounts[mood] || 0;
            const colors = MOOD_COLORS[mood];
            return (
              <div
                key={mood}
                className={`p-3.5 rounded-[20px] border ${colors.badge} flex flex-col items-center text-center`}
              >
                <span className="text-xs font-bold">{mood}</span>
                <span className="text-xl font-black mt-0.5 tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two Column Layout: Recent Check-ins & Recent Completed Activities */}
      <div className="grid sm:grid-cols-2 gap-6">
        {/* Recent Check-ins */}
        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-[#ecfdf5] flex items-center justify-between">
            <span>Recent Check-ins</span>
            <span className="text-xs font-normal text-[#a7c4b8]">
              {recentCheckins.length} recorded
            </span>
          </h2>

          {recentCheckins.length === 0 ? (
            <div className="forest-glass p-6 border-dashed text-center text-[#a7c4b8] text-xs">
              No check-ins yet. Take your first one today!
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentCheckins.slice(0, 8).map((chk) => {
                const colors = MOOD_COLORS[chk.mood];
                return (
                  <div
                    key={chk.id}
                    className="forest-glass p-4 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs px-2.5 py-0.5 rounded-full font-bold border ${colors.badge}`}
                      >
                        {chk.mood}
                      </span>
                      <span className="text-[11px] text-[#a7c4b8]">
                        {formatDate(chk.created_at)}
                      </span>
                    </div>
                    {chk.note && (
                      <p className="text-xs text-[#d5ede3] line-clamp-2 italic">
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
          <h2 className="text-base font-extrabold text-[#ecfdf5] flex items-center justify-between">
            <span>Practices &amp; Feedback</span>
            <span className="text-xs font-normal text-[#a7c4b8]">
              {recentSessions.length} sessions
            </span>
          </h2>

          {recentSessions.length === 0 ? (
            <div className="forest-glass p-6 border-dashed text-center text-[#a7c4b8] text-xs">
              No completed sessions yet. Start a recommended practice!
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentSessions.slice(0, 8).map((sess) => {
                const feedbackBadge = sess.feedback
                  ? RATING_BADGES[sess.feedback.rating]
                  : null;

                return (
                  <div
                    key={sess.id}
                    className="forest-glass p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-sm text-[#ecfdf5]">
                        {sess.activity?.title || sess.activity_id}
                      </div>
                      <span className="text-[11px] text-[#a7c4b8]">
                        {formatDate(sess.completed_at || sess.started_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#a7c4b8] capitalize">
                        {sess.activity?.type || 'Practice'} ({sess.activity?.duration_minutes || 2}m)
                      </span>

                      {feedbackBadge ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold border text-[11px] ${feedbackBadge.color}`}
                        >
                          <span aria-hidden="true">{feedbackBadge.icon}</span>
                          <span>{feedbackBadge.label}</span>
                        </span>
                      ) : sess.completed ? (
                        <span className="text-[11px] text-[#a7c4b8] bg-white/10 px-2.5 py-0.5 rounded-full">
                          Completed
                        </span>
                      ) : (
                        <span className="text-[11px] text-amber-200 bg-amber-400/15 px-2.5 py-0.5 rounded-full">
                          Incomplete
                        </span>
                      )}
                    </div>

                    {sess.journalEntry && (
                      <div className="mt-1.5 p-3 rounded-2xl bg-[#071f19]/60 border border-white/12 text-xs space-y-0.5">
                        <span className="text-[#6ee7b7] text-[10px] uppercase font-bold tracking-wider">
                          Journal Note
                        </span>
                        <p className="text-[#ecfdf5] italic">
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

      {/* Playbook & Contextual Helpfulness Insights (Phase 3) */}
      <section aria-label="Coping playbook insights" className="space-y-4">
        {data.playbookSummary && data.playbookSummary.pendingFollowups.length > 0 && (
          <div className="forest-glass-strong p-4 border border-[#a3e635]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-[#a3e635]">
                Optional follow-up ready ({data.playbookSummary.pendingFollowups.length})
              </div>
              <p className="text-[#d5ede3]">
                You opted in to check how relief held after {data.playbookSummary.pendingFollowups[0].activity_title || 'your practice'}.
              </p>
            </div>
            <Link
              href="/playbook"
              className="shrink-0 px-4 py-1.5 rounded-full bg-[#a3e635] text-[#0b2a22] text-xs font-extrabold hover:bg-[#bef264]"
            >
              Respond in Playbook →
            </Link>
          </div>
        )}

        <div className="forest-glass p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[#ecfdf5]">
                Coping Playbook &amp; Self-Reported Outcomes
              </h2>
              <p className="text-xs text-[#a7c4b8]">
                Recorded helpfulness counts, context patterns, and saved favorites (not clinical efficacy).
              </p>
            </div>
            <Link
              href="/playbook"
              className="px-4 py-1.5 rounded-full bg-[#6ee7b7]/20 hover:bg-[#6ee7b7]/35 border border-[#6ee7b7]/40 text-xs font-bold text-[#ecfdf5]"
            >
              Open Playbook →
            </Link>
          </div>

          {!data.playbookSummary || data.playbookSummary.totalObservations === 0 ? (
            <div className="rounded-2xl bg-[#071f19]/45 border border-white/10 p-4 text-xs text-[#a7c4b8]">
              No self-reported feedback observations recorded yet. Rate exercises optionally after finishing to build your personal coping playbook.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Observation counts */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="rounded-2xl bg-[#071f19]/50 border border-white/10 p-3">
                  <div className="text-lg font-black text-[#a3e635]">
                    {data.playbookSummary.ratingCounts.yes}
                  </div>
                  <div className="text-[11px] text-[#a7c4b8]">Helpful (Yes)</div>
                </div>
                <div className="rounded-2xl bg-[#071f19]/50 border border-white/10 p-3">
                  <div className="text-lg font-black text-amber-200">
                    {data.playbookSummary.ratingCounts.a_little}
                  </div>
                  <div className="text-[11px] text-[#a7c4b8]">A little</div>
                </div>
                <div className="rounded-2xl bg-[#071f19]/50 border border-white/10 p-3">
                  <div className="text-lg font-black text-[#ecfdf5]">
                    {data.playbookSummary.ratingCounts.no}
                  </div>
                  <div className="text-[11px] text-[#a7c4b8]">Not helpful</div>
                </div>
                <div className="rounded-2xl bg-[#071f19]/50 border border-rose-300/20 p-3">
                  <div className="text-lg font-black text-rose-200">
                    {data.playbookSummary.ratingCounts.uncomfortable}
                  </div>
                  <div className="text-[11px] text-[#a7c4b8]">Uncomfortable</div>
                </div>
              </div>

              {/* Context-specific patterns & Saved favorites */}
              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <h3 className="font-bold text-[#6ee7b7]">Observed context patterns</h3>
                  {data.playbookSummary.observedPatterns.length === 0 ? (
                    <p className="text-[#a7c4b8]">Not enough positive context observations yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {data.playbookSummary.observedPatterns.slice(0, 4).map((pat, i) => (
                        <li key={i} className="rounded-xl bg-[#071f19]/45 border border-white/10 p-2.5 text-[#ecfdf5]">
                          {pat.pattern_text}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="font-bold text-[#6ee7b7]">
                    Saved strategies ({data.playbookSummary.preferences.saved_activity_ids.length}) &amp; Negative flags
                  </h3>
                  {data.playbookSummary.distressMeasurements.length > 0 ? (
                    <ul className="space-y-1.5">
                      {data.playbookSummary.distressMeasurements.slice(0, 3).map((m) => (
                        <li key={m.session_id} className="rounded-xl bg-[#071f19]/45 border border-white/10 p-2.5 text-[#ecfdf5]">
                          {m.activity_title}: Distress {m.before}/10 → {m.after}/10
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[#a7c4b8]">
                      Optional before/after distress scores appear here only when entered. Completion alone is never counted as distress reduction.
                    </p>
                  )}

                  {data.playbookSummary.negativeExperiences.length > 0 && (
                    <div className="pt-1 space-y-1">
                      {data.playbookSummary.negativeExperiences.slice(0, 2).map((neg) => (
                        <div key={neg.activity_id} className="rounded-xl bg-rose-500/10 border border-rose-300/25 p-2 text-rose-100">
                          {neg.pattern_text}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Proactive In-App Reminders & Follow-Ups */}
      <RemindersBanner />

      {/* Accessible Human Support Resources */}
      <HumanSupportCard />

      {/* Privacy & Delete Data Section */}
      <div className="pt-6 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-0.5 text-xs text-[#a7c4b8]">
          <p className="font-bold text-[#ecfdf5]">Privacy &amp; Data Control</p>
          <p>You can erase all your stored check-ins, sessions, and journal entries anytime.</p>
        </div>

        <button
          type="button"
          onClick={() => setShowDeleteConfirm(true)}
          className="px-4 py-2 text-xs font-bold text-rose-100 hover:text-white bg-rose-500/20 hover:bg-rose-500/40 border border-rose-300/40 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
        >
          Delete my data
        </button>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 bg-[#041410]/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[#0e352b] rounded-[28px] p-6 max-w-sm w-full space-y-4 shadow-2xl border border-white/20 text-[#ecfdf5]">
            <h3 id="delete-dialog-title" className="text-lg font-extrabold text-[#ecfdf5]">
              Erase all your data?
            </h3>
            <p className="text-sm text-[#a7c4b8] leading-relaxed">
              This will permanently delete all your check-ins, completed activities, feedback, and private journal entries from this device.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 px-4 rounded-full border border-white/20 bg-white/10 text-[#ecfdf5] font-semibold text-sm hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAllData}
                className="flex-1 py-2.5 px-4 rounded-full bg-rose-500 text-white font-bold text-sm hover:bg-rose-600 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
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
