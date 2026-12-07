'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardData, Mood, Rating } from '@/types';
import { RemindersBanner } from '@/components/RemindersBanner';
import { HumanSupportCard } from '@/components/HumanSupportCard';
import { AcornMark, MindoraLeafMark, MushroomMark } from '@/components/BotanicalMarks';

const MOOD_COLORS: Record<
  Mood,
  { badge: string; textHex: string }
> = {
  Anxious: {
    badge: 'bg-[#2f2b1f] text-[#d9b43a] border-[#c9a227]/45',
    textHex: 'text-[#d9b43a]',
  },
  Stressed: {
    badge: 'bg-[#33241d] text-[#d98457] border-[#b5653a]/50',
    textHex: 'text-[#d98457]',
  },
  Sad: {
    badge: 'bg-[#222d35] text-[#8eb0c9] border-[#6f8aa0]/50',
    textHex: 'text-[#8eb0c9]',
  },
  Overwhelmed: {
    badge: 'bg-[#2b2732] text-[#b5a3ca] border-[#7a6a8a]/50',
    textHex: 'text-[#b5a3ca]',
  },
  Okay: {
    badge: 'bg-[#263529] text-[#8aa66b] border-[#8aa66b]/45',
    textHex: 'text-[#8aa66b]',
  },
};

const RATING_BADGES: Record<Rating, { label: string; color: string }> = {
  yes: {
    label: 'Helpful',
    color: 'bg-[#2a3a2f] text-[#8aa66b] border-[#6b8f4e]/55',
  },
  a_little: {
    label: 'A little',
    color: 'bg-[#2f2b1f] text-[#d9b43a] border-[#c9a227]/45',
  },
  no: {
    label: 'Not helpful',
    color: 'bg-[#1f2a22] text-[#b9bfa9] border-[rgba(239,232,214,0.22)]',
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
        <div className="w-9 h-9 border-2 border-[#8aa66b] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#b9bfa9] font-medium">Loading your wellbeing history...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 forest-glass text-center space-y-4">
        <MushroomMark className="w-8 h-8 mx-auto text-[#c78d62]" />
        <h2 className="font-display text-xl font-bold text-[#efe8d6]">Dashboard Unavailable</h2>
        <p className="text-sm text-[#b9bfa9]">{error || 'Could not load data'}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="earthy-btn-primary px-5 py-2.5 text-sm"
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
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-[rgba(239,232,214,0.16)]">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#efe8d6]">
            Wellbeing Dashboard
          </h1>
          <p className="text-sm text-[#b9bfa9]">
            A quiet overview of your recent practices and check-in history.
          </p>
        </div>

        <Link
          href="/"
          className="earthy-btn-primary px-5 py-2.5 text-sm focus:outline-none"
        >
          + New Check-in
        </Link>
      </div>

      {process.env.NODE_ENV === 'production' && (
        <div
          role="note"
          className="p-4 rounded-[10px] bg-[#2f2b1f] border border-[#c9a227]/45 text-xs sm:text-sm text-[#efe8d6]"
        >
          Storage notice: history is isolated to your browser session cookie in local server storage and may reset on ephemeral hosts. Avoid entering sensitive personal information.
        </div>
      )}

      {deleteSuccessMessage && (
        <div
          role="status"
          className="p-4 rounded-[10px] bg-[#2a3a2f] border border-[#6b8f4e]/60 text-[#efe8d6] text-sm flex items-center justify-between gap-2"
        >
          <span>✓ {deleteSuccessMessage}</span>
          <button
            type="button"
            onClick={() => setDeleteSuccessMessage(null)}
            aria-label="Dismiss notice"
            className="text-[#b9bfa9] hover:text-[#efe8d6] font-bold px-2"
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
                stroke="rgba(239,232,214,0.14)"
                strokeWidth="9"
              />
              <circle
                cx="50"
                cy="50"
                r={ringRadius}
                fill="none"
                stroke="#8aa66b"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-all duration-500 motion-reduce:transition-none"
              />
            </svg>
            <div className="absolute text-xl font-bold text-[#efe8d6] tabular-nums">
              {stats.completionRate}%
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-semibold text-[#b9bfa9] uppercase tracking-wider">
              Completion Rate
            </span>
            <div className="text-xl sm:text-2xl font-bold text-[#efe8d6]">
              {stats.completedSessions}{' '}
              <span className="text-sm font-medium text-[#b9bfa9]">completed sessions</span>
            </div>
            <p className="text-xs text-[#b9bfa9]">
              {stats.totalSessions} total started • sessions finished
            </p>
          </div>
        </div>

        {/* Mindful Minutes */}
        <div className="forest-glass p-5 flex flex-col justify-center space-y-1">
          <span className="text-xs font-semibold text-[#b9bfa9] uppercase tracking-wider">
            Total Time
          </span>
          <div className="font-display text-3xl font-bold text-[#8aa66b] tabular-nums">
            {stats.totalMinutesPracticed}m
          </div>
          <span className="text-xs text-[#b9bfa9]">mindful minutes</span>
        </div>

        {/* Check-ins Logged */}
        <div className="forest-glass p-5 flex flex-col justify-center space-y-1">
          <span className="text-xs font-semibold text-[#b9bfa9] uppercase tracking-wider">
            Check-ins
          </span>
          <div className="font-display text-3xl font-bold text-[#c78d62] tabular-nums">
            {recentCheckins.length}
          </div>
          <span className="text-xs text-[#b9bfa9]">total moods logged</span>
        </div>
      </div>

      {/* Last 7 Check-ins Coloured Dot Mood Strip (Tap a dot to reveal note) */}
      <section aria-label="Last 7 check-ins mood strip" className="forest-glass p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-[#efe8d6]">
              Recent mood strip (last 7 check-ins)
            </h2>
            <p className="text-xs text-[#b9bfa9]">
              Tap any coloured dot to inspect that check-in&apos;s note.
            </p>
          </div>
        </div>

        {last7Checkins.length === 0 ? (
          <p className="text-xs text-[#b9bfa9] italic">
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
                    className={`group flex flex-col items-center gap-1.5 p-2 rounded-[8px] border transition-colors focus:outline-none ${
                      isSelected
                        ? 'bg-[#26352b] border-2 border-[#b5653a]'
                        : 'border-transparent hover:bg-[#26352b]/70'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full border flex items-center justify-center ${colors.badge}`}
                    >
                      <MindoraLeafMark className={`w-3.5 h-3.5 ${colors.textHex}`} />
                    </span>
                    <span className="text-[11px] font-semibold text-[#b9bfa9]">
                      {chk.mood.slice(0, 4)}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedStripCheckin && (
              <div className="earthy-paper-card p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${
                      MOOD_COLORS[selectedStripCheckin.mood].badge
                    }`}
                  >
                    {selectedStripCheckin.mood}
                  </span>
                  <span className="text-xs text-[#6e6b58]">
                    {formatDate(selectedStripCheckin.created_at)}
                  </span>
                </div>
                <p className="text-sm text-[#2b2a22] font-display italic">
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
        <h2 className="font-display text-base font-bold text-[#efe8d6]">
          Mood history distribution
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {(Object.keys(stats.moodCounts) as Mood[]).map((mood) => {
            const count = stats.moodCounts[mood] || 0;
            const colors = MOOD_COLORS[mood];
            return (
              <div
                key={mood}
                className={`p-3.5 rounded-[8px] border ${colors.badge} flex flex-col items-center text-center`}
              >
                <span className="text-xs font-semibold">{mood}</span>
                <span className="font-display text-xl font-bold mt-0.5 tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Two Column Layout: Recent Check-ins & Recent Completed Activities */}
      <div className="grid sm:grid-cols-2 gap-6">
        {/* Recent Check-ins */}
        <div className="space-y-3">
          <h2 className="font-display text-lg font-bold text-[#efe8d6] flex items-center justify-between">
            <span>Recent check-ins</span>
            <span className="font-sans text-xs font-normal text-[#b9bfa9]">
              {recentCheckins.length} recorded
            </span>
          </h2>

          {recentCheckins.length === 0 ? (
            <div className="forest-glass p-6 border-dashed text-center text-[#b9bfa9] text-xs space-y-2">
              <AcornMark className="w-7 h-7 mx-auto text-[#a7ab8f]" />
              <p>No check-ins yet. Take your first one today!</p>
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
                        className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${colors.badge}`}
                      >
                        {chk.mood}
                      </span>
                      <span className="text-[11px] text-[#b9bfa9]">
                        {formatDate(chk.created_at)}
                      </span>
                    </div>
                    {chk.note && (
                      <p className="text-xs text-[#efe8d6]/90 line-clamp-2 italic">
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
          <h2 className="font-display text-lg font-bold text-[#efe8d6] flex items-center justify-between">
            <span>Practices &amp; feedback</span>
            <span className="font-sans text-xs font-normal text-[#b9bfa9]">
              {recentSessions.length} sessions
            </span>
          </h2>

          {recentSessions.length === 0 ? (
            <div className="forest-glass p-6 border-dashed text-center text-[#b9bfa9] text-xs space-y-2">
              <MushroomMark className="w-7 h-7 mx-auto text-[#a7ab8f]" />
              <p>No completed sessions yet. Start a recommended practice!</p>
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
                      <div className="font-semibold text-sm text-[#efe8d6]">
                        {sess.activity?.title || sess.activity_id}
                      </div>
                      <span className="text-[11px] text-[#b9bfa9]">
                        {formatDate(sess.completed_at || sess.started_at)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[#b9bfa9] capitalize">
                        {sess.activity?.type || 'Practice'} ({sess.activity?.duration_minutes || 2}m)
                      </span>

                      {feedbackBadge ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-semibold border text-[11px] ${feedbackBadge.color}`}
                        >
                          <span>{feedbackBadge.label}</span>
                        </span>
                      ) : sess.completed ? (
                        <span className="text-[11px] text-[#b9bfa9] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] px-2.5 py-0.5 rounded-full">
                          Completed
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#d9b43a] bg-[#2f2b1f] border border-[#c9a227]/40 px-2.5 py-0.5 rounded-full">
                          Incomplete
                        </span>
                      )}
                    </div>

                    {sess.journalEntry && (
                      <div className="earthy-paper-card mt-1.5 p-3 text-xs space-y-0.5">
                        <span className="text-[#6e6b58] text-[10px] uppercase font-semibold tracking-wider">
                          Journal Note
                        </span>
                        <p className="text-[#2b2a22] italic">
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
          <div className="forest-glass-strong p-4 border-[#b5653a]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="font-semibold text-[#d9b43a]">
                Optional follow-up ready ({data.playbookSummary.pendingFollowups.length})
              </div>
              <p className="text-[#efe8d6]/90">
                You opted in to check how relief held after {data.playbookSummary.pendingFollowups[0].activity_title || 'your practice'}.
              </p>
            </div>
            <Link
              href="/playbook"
              className="earthy-btn-primary shrink-0 px-4 py-2 text-xs"
            >
              Respond in Playbook →
            </Link>
          </div>
        )}

        <div className="forest-glass p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#efe8d6]">
                Coping Playbook &amp; Self-Reported Outcomes
              </h2>
              <p className="text-xs text-[#b9bfa9]">
                Recorded helpfulness counts, context patterns, and saved favorites (not clinical efficacy).
              </p>
            </div>
            <Link
              href="/playbook"
              className="earthy-btn-secondary px-4 py-2 text-xs"
            >
              Open Playbook →
            </Link>
          </div>

          {!data.playbookSummary || data.playbookSummary.totalObservations === 0 ? (
            <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-4 text-xs text-[#b9bfa9]">
              No self-reported feedback observations recorded yet. Rate exercises optionally after finishing to build your personal coping playbook.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Observation counts */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3">
                  <div className="font-display text-lg font-bold text-[#8aa66b]">
                    {data.playbookSummary.ratingCounts.yes}
                  </div>
                  <div className="text-[11px] text-[#b9bfa9]">Helpful (Yes)</div>
                </div>
                <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3">
                  <div className="font-display text-lg font-bold text-[#d9b43a]">
                    {data.playbookSummary.ratingCounts.a_little}
                  </div>
                  <div className="text-[11px] text-[#b9bfa9]">A little</div>
                </div>
                <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3">
                  <div className="font-display text-lg font-bold text-[#efe8d6]">
                    {data.playbookSummary.ratingCounts.no}
                  </div>
                  <div className="text-[11px] text-[#b9bfa9]">Not helpful</div>
                </div>
                <div className="rounded-[8px] bg-[#1f2a22] border border-[#b5653a]/35 p-3">
                  <div className="font-display text-lg font-bold text-[#d98457]">
                    {data.playbookSummary.ratingCounts.uncomfortable}
                  </div>
                  <div className="text-[11px] text-[#b9bfa9]">Uncomfortable</div>
                </div>
              </div>

              {/* Context-specific patterns & Saved favorites */}
              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <h3 className="font-semibold text-[#c78d62]">Observed context patterns</h3>
                  {data.playbookSummary.observedPatterns.length === 0 ? (
                    <p className="text-[#b9bfa9]">Not enough positive context observations yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {data.playbookSummary.observedPatterns.slice(0, 4).map((pat, i) => (
                        <li key={i} className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-2.5 text-[#efe8d6]">
                          {pat.pattern_text}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold text-[#c78d62]">
                    Saved strategies ({data.playbookSummary.preferences.saved_activity_ids.length}) &amp; Negative flags
                  </h3>
                  {data.playbookSummary.distressMeasurements.length > 0 ? (
                    <ul className="space-y-1.5">
                      {data.playbookSummary.distressMeasurements.slice(0, 3).map((m) => (
                        <li key={m.session_id} className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-2.5 text-[#efe8d6]">
                          {m.activity_title}: Distress {m.before}/10 → {m.after}/10
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[#b9bfa9]">
                      Optional before/after distress scores appear here only when entered. Completion alone is never counted as distress reduction.
                    </p>
                  )}

                  {data.playbookSummary.negativeExperiences.length > 0 && (
                    <div className="pt-1 space-y-1">
                      {data.playbookSummary.negativeExperiences.slice(0, 2).map((neg) => (
                        <div key={neg.activity_id} className="rounded-[8px] bg-[#33241d] border border-[#b5653a]/40 p-2 text-[#efe8d6]">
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
      <div className="pt-6 border-t border-[rgba(239,232,214,0.16)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-0.5 text-xs text-[#b9bfa9]">
          <p className="font-semibold text-[#efe8d6]">Privacy &amp; Data Control</p>
          <p>You can erase all your stored check-ins, sessions, and journal entries anytime.</p>
        </div>

        <button
          type="button"
          onClick={() => setShowDeleteConfirm(true)}
          className="px-4 py-2 text-xs font-semibold text-[#efe8d6] bg-[#7b3121] hover:bg-[#943c29] border border-[#b5653a]/50 rounded-[7px] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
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
          className="fixed inset-0 z-50 bg-[#121914]/85 flex items-center justify-center p-4"
        >
          <div className="bg-[#26352b] rounded-[12px] p-6 max-w-sm w-full space-y-4 shadow-xl border border-[rgba(239,232,214,0.24)] text-[#efe8d6]">
            <h3 id="delete-dialog-title" className="font-display text-lg font-bold text-[#efe8d6]">
              Erase all your data?
            </h3>
            <p className="text-sm text-[#b9bfa9] leading-relaxed">
              This will permanently delete all your check-ins, completed activities, feedback, and private journal entries from this device.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="earthy-btn-secondary flex-1 py-2.5 px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteAllData}
                className="flex-1 py-2.5 px-4 rounded-[8px] bg-[#8c3825] text-[#efe8d6] font-semibold text-sm hover:bg-[#a6442e] border border-[#c78d62]/30 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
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
