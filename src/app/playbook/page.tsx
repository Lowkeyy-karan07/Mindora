'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getAllActivities } from '@/lib/catalog';
import { ACTIVITY_TYPES, ActivityType, PlaybookSummary, Rating, RemindersPayload } from '@/types';
import { HumanSupportCard } from '@/components/HumanSupportCard';

const TYPE_LABELS: Record<ActivityType, string> = {
  breathing: 'Breathing',
  grounding: 'Grounding',
  journaling: 'Journaling',
  break: 'Quick Break',
};

export default function PlaybookPage() {
  const router = useRouter();
  const catalog = getAllActivities();
  const [summary, setSummary] = useState<PlaybookSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedAddFavorite, setSelectedAddFavorite] = useState<string>(catalog[0]?.id || '');
  const [selectedAddExclude, setSelectedAddExclude] = useState<string>(catalog[0]?.id || '');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [remindersData, setRemindersData] = useState<RemindersPayload | null>(null);

  const loadPlaybook = async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/playbook');
      if (!res.ok) throw new Error('Could not load your coping playbook');
      const data = (await res.json()) as PlaybookSummary;
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load playbook');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function initLoad() {
      try {
        const [pbRes, remRes] = await Promise.all([
          fetch('/api/playbook'),
          fetch('/api/reminders'),
        ]);
        if (!pbRes.ok) throw new Error('Could not load your coping playbook');
        const data = (await pbRes.json()) as PlaybookSummary;
        if (!cancelled) setSummary(data);
        if (remRes.ok && !cancelled) {
          setRemindersData((await remRes.json()) as RemindersPayload);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load playbook');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initLoad();
    return () => {
      cancelled = true;
    };
  }, []);

  const patchPreferences = async (patch: Record<string, unknown>, message?: string) => {
    try {
      setSaving(true);
      setError(null);
      const res = await fetch('/api/playbook', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Could not save preference update');
      const updated = (await res.json()) as PlaybookSummary;
      setSummary(updated);
      if (message) setNotice(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const patchReminderPrefs = async (patch: Record<string, unknown>, msg?: string) => {
    try {
      setSaving(true);
      setError(null);
      const res = await fetch('/api/reminders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Could not update reminder settings');
      setRemindersData((await res.json()) as RemindersPayload);
      if (msg) setNotice(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setSaving(false);
    }
  };

  const handleReminderItemAction = async (
    action: 'dismiss' | 'postpone' | 'delete',
    reminderId: string
  ) => {
    try {
      setSaving(true);
      const res =
        action === 'delete'
          ? await fetch(`/api/reminders?id=${encodeURIComponent(reminderId)}`, { method: 'DELETE' })
          : await fetch('/api/reminders', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                action === 'postpone'
                  ? { action: 'postpone', reminderId, minutes: 30 }
                  : { action: 'dismiss', reminderId }
              ),
            });
      if (res.ok) {
        setRemindersData((await res.json()) as RemindersPayload);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBrowserAlerts = async () => {
    if (!remindersData) return;
    if (remindersData.preferences.browser_notifications_enabled) {
      await patchReminderPrefs(
        { browser_notifications_enabled: false },
        'Turned off optional browser notifications.'
      );
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setError('Browser notifications are not supported in this browser environment.');
      return;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    if (perm !== 'granted') {
      setError('Browser notification permission was not granted.');
      return;
    }
    await patchReminderPrefs(
      { browser_notifications_enabled: true },
      'Enabled optional non-sensitive in-app browser notifications.'
    );
  };

  const handleAction = async (payload: Record<string, unknown>, message: string) => {
    try {
      setSaving(true);
      setError(null);
      const res = await fetch('/api/playbook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error('Action failed');
      const updated = (await res.json()) as PlaybookSummary;
      setSummary(updated);
      setNotice(message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setSaving(false);
    }
  };

  const handleStartSaved = async (activityId: string) => {
    try {
      setSaving(true);
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activityId }),
      });
      if (!res.ok) throw new Error('Could not start saved exercise');
      const data = await res.json();
      if (data.session?.id) {
        router.push(`/activity/${data.session.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start activity');
      setSaving(false);
    }
  };

  const handleExportData = async () => {
    try {
      const res = await fetch('/api/playbook?format=export');
      if (!res.ok) throw new Error('Could not export data');
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mindora-playbook-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('Exported your personal Mindora playbook and history JSON.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleDeleteAll = async () => {
    try {
      setSaving(true);
      const res = await fetch('/api/data', { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      try {
        sessionStorage.removeItem('mindora_active_plan');
        sessionStorage.removeItem('mindora_notified_reminder_ids');
      } catch {
        // ignore storage restrictions
      }
      setShowDeleteConfirm(false);
      await loadPlaybook();
      const remRes = await fetch('/api/reminders');
      if (remRes.ok) {
        setRemindersData((await remRes.json()) as RemindersPayload);
      }
      setNotice('All stored check-ins, sessions, preferences, and playbook data deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deletion failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-9 h-9 border-2 border-[#8aa66b] border-t-transparent rounded-full animate-spin motion-reduce:animate-none" />
        <p className="text-sm text-[#b9bfa9] font-medium">Loading your coping playbook...</p>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="max-w-md mx-auto my-12 p-6 forest-glass text-center space-y-4">
        <h1 className="font-display text-xl font-bold text-[#efe8d6]">Playbook Unavailable</h1>
        <p className="text-sm text-[#b9bfa9]">{error || 'Could not load playbook.'}</p>
        <button
          type="button"
          onClick={loadPlaybook}
          className="earthy-btn-primary px-5 py-2.5 text-sm"
        >
          Retry
        </button>
      </div>
    );
  }

  const { preferences, observedPatterns, negativeExperiences, pendingFollowups, totalObservations } =
    summary;

  return (
    <div className="space-y-6 pb-12 mindora-page-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[rgba(239,232,214,0.16)]">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#efe8d6]">
            Personal Coping Playbook
          </h1>
          <p className="text-sm text-[#b9bfa9]">
            Strategies you prefer and patterns observed from your reported feedback.
          </p>
        </div>

        <Link
          href="/"
          className="earthy-btn-primary px-5 py-2.5 text-sm"
        >
          + Check In
        </Link>
      </div>

      {/* Honest limitation disclaimer */}
      <div className="forest-glass p-4 border border-[rgba(239,232,214,0.16)] text-xs text-[#efe8d6]/85 leading-relaxed">
        <strong className="text-[#efe8d6]">How Mindora learns:</strong> Recommendations combine
        your declared preferences with self-reported helpfulness (Bayesian-smoothed so one or two
        sessions stay cautious). Self-reported ratings reflect personal suitability, not clinical
        effectiveness or causal proof.
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-[10px] bg-[#3b211b] border border-[#b5653a]/55 text-[#efe8d6] text-sm">
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="p-3.5 rounded-[10px] bg-[#2a3a2f] border border-[#6b8f4e]/55 text-[#efe8d6] text-sm flex items-center justify-between gap-2">
          <span>✓ {notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice" className="font-bold text-[#8aa66b]">
            ✕
          </button>
        </div>
      )}

      {/* Pending In-App Follow-ups (Delayed Outcome Check) */}
      {pendingFollowups.length > 0 && (
        <section aria-label="Pending follow-ups" className="forest-glass-strong p-5 border-[#b5653a]/55 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#efe8d6]">
              Delayed check-in (opt-in return follow-up)
            </h2>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#2f2b1f] text-[#d9b43a] border border-[#c9a227]/40">
              {pendingFollowups.length} pending
            </span>
          </div>
          <p className="text-xs text-[#b9bfa9]">
            You opted in to check back 15–20 minutes after completing a practice. Shown here on return; Mindora never sends automatic background alerts.
          </p>
          <div className="space-y-2.5">
            {pendingFollowups.map((item) => (
              <div key={item.id} className="rounded-[9px] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs">
                  <div className="font-bold text-[#efe8d6] text-sm">
                    {item.activity_title || item.activity_id}
                  </div>
                  <div className="text-[#b9bfa9]">
                    {item.is_due ? 'Follow-up window ready — did relief hold?' : 'Scheduled follow-up when you revisit.'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['yes', 'a_little', 'no'] as Rating[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        handleAction(
                          { action: 'answer_followup', sessionId: item.session_id, rating: r },
                          'Saved delayed follow-up feedback.'
                        )
                      }
                      className="earthy-btn-secondary px-3 py-1 text-xs capitalize"
                    >
                      {r === 'a_little' ? 'A little' : r}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      handleAction({ action: 'dismiss_followup', followupId: item.id }, 'Follow-up dismissed.')
                    }
                    className="px-2.5 py-1 text-xs text-[#b9bfa9] hover:text-[#efe8d6] underline"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Section 1: Observed Feedback Patterns */}
      <section aria-label="Observed feedback patterns" className="forest-glass p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#1f2a22] text-[#8aa66b] border border-[#6b8f4e]/45">
              Observed feedback patterns
            </span>
            <h2 className="font-display text-lg font-bold text-[#efe8d6] mt-1.5">
              What seems helpful in context
            </h2>
          </div>
          <span className="text-xs font-semibold text-[#b9bfa9]">
            {totalObservations} feedback observation{totalObservations === 1 ? '' : 's'}
          </span>
        </div>

        {observedPatterns.length === 0 ? (
          <div className="rounded-[9px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-4 text-xs text-[#b9bfa9] space-y-1">
            <p className="font-semibold text-[#efe8d6]">Insufficient information yet</p>
            <p>
              Complete a few exercises and optionally tap Yes / A little / No afterward. Mindora keeps everything on neutral prior (0.50) until your observations build up.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {observedPatterns.map((pat, idx) => (
              <li
                key={`${pat.activity_id}-${pat.context_kind}-${pat.context_value}-${idx}`}
                className="earthy-paper-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#2b2a22]">{pat.pattern_text}</p>
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#6e6b58]">
                    <span>{pat.observationCount} observation(s)</span>
                    <span>•</span>
                    <span>
                      {pat.sufficientData ? 'Repeated pattern' : 'Insufficient sample size for strong conclusions'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleStartSaved(pat.activity_id)}
                  className="earthy-btn-primary shrink-0 px-3.5 py-1.5 text-xs"
                >
                  Practice →
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Section 2: Saved Favorites & Declared Preferences */}
      <section aria-label="User-declared preferences" className="forest-glass p-5 sm:p-6 space-y-5">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#2f2b1f] text-[#d9b43a] border border-[#c9a227]/45">
            User-declared preferences
          </span>
          <h2 className="font-display text-lg font-bold text-[#efe8d6] mt-1.5">
            Saved Favorites &amp; Formats
          </h2>
        </div>

        {/* Saved favorites list */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#efe8d6]">Saved favorite exercises</h3>
            <div className="flex items-center gap-2">
              <label htmlFor="add-favorite-select" className="sr-only">
                Choose exercise to save
              </label>
              <select
                id="add-favorite-select"
                value={selectedAddFavorite}
                onChange={(e) => setSelectedAddFavorite(e.target.value)}
                className="px-3 py-1.5 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.22)] text-xs text-[#efe8d6] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227]"
              >
                {catalog.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.duration_minutes}m)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={saving || preferences.saved_activity_ids.includes(selectedAddFavorite)}
                onClick={() =>
                  patchPreferences(
                    { saved_activity_ids: [...preferences.saved_activity_ids, selectedAddFavorite] },
                    'Saved strategy to Playbook.'
                  )
                }
                className="earthy-btn-secondary px-3 py-1.5 text-xs disabled:opacity-40"
              >
                + Save
              </button>
            </div>
          </div>

          {preferences.saved_activity_ids.length === 0 ? (
            <p className="text-xs text-[#b9bfa9] bg-[#1f2a22] rounded-[9px] p-3 border border-[rgba(239,232,214,0.14)]">
              No saved favorites yet. Add an exercise above so it appears here for quick 1-tap access.
            </p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2.5">
              {preferences.saved_activity_ids.map((id) => {
                const act = catalog.find((c) => c.id === id);
                if (!act) return null;
                return (
                  <div
                    key={id}
                    className="rounded-[9px] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] p-3.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#efe8d6]">{act.title}</div>
                      <div className="text-[11px] text-[#b9bfa9] capitalize">
                        {act.type} • {act.duration_minutes} min
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleStartSaved(act.id)}
                        className="earthy-btn-primary px-3 py-1 text-xs"
                      >
                        Start →
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={`Remove ${act.title}`}
                        onClick={() =>
                          patchPreferences(
                            {
                              saved_activity_ids: preferences.saved_activity_ids.filter(
                                (s) => s !== act.id
                              ),
                            },
                            `Removed ${act.title} from favorites.`
                          )
                        }
                        className="px-2 py-1 text-xs text-[#b9bfa9] hover:text-[#d98457]"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Preferred duration & guidance format */}
        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-[rgba(239,232,214,0.14)] text-xs">
          <div className="space-y-2">
            <span className="block font-semibold text-[#efe8d6]">Preferred exercise duration</span>
            <div className="flex flex-wrap gap-1.5">
              {[null, 1, 2, 3, 5].map((mins) => (
                <button
                  key={mins ?? 'any'}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchPreferences({ preferred_duration: mins }, 'Updated preferred duration.')
                  }
                  className={`px-3 py-1 rounded-[6px] border font-semibold ${
                    preferences.preferred_duration === mins
                      ? 'bg-[#964f29] text-[#efe8d6] border-[#b5653a]'
                      : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.18)]'
                  }`}
                >
                  {mins ? `${mins} min` : 'Any length'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block font-semibold text-[#efe8d6]">Preferred guidance format</span>
            <div className="flex flex-wrap gap-1.5">
              {([null, 'short', 'standard', 'detailed'] as const).map((fmt) => (
                <button
                  key={fmt ?? 'auto'}
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    patchPreferences({ preferred_guidance_length: fmt }, 'Updated guidance format.')
                  }
                  className={`px-3 py-1 rounded-[6px] border font-semibold capitalize ${
                    preferences.preferred_guidance_length === fmt
                      ? 'bg-[#964f29] text-[#efe8d6] border-[#b5653a]'
                      : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.18)]'
                  }`}
                >
                  {fmt ?? 'Auto'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Follow-up Check-in Opt-In */}
        <div className="pt-2 border-t border-[rgba(239,232,214,0.14)] text-xs space-y-2">
          <span className="block font-semibold text-[#efe8d6]">
            Optional delayed helpfulness follow-up (in-app when you return)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving}
              aria-pressed={preferences.followup_opt_in}
              onClick={() =>
                patchPreferences(
                  { followup_opt_in: !preferences.followup_opt_in },
                  preferences.followup_opt_in
                    ? 'Turned off automatic in-app follow-up prompt.'
                    : 'Enabled optional 15–20 min return follow-up.'
                )
              }
              className={`px-3 py-1 rounded-[6px] border font-semibold ${
                preferences.followup_opt_in
                  ? 'bg-[#2a3a2f] text-[#8aa66b] border-[#6b8f4e]'
                  : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.18)]'
              }`}
            >
              {preferences.followup_opt_in ? '✓ Enabled (opt-in)' : 'Off by default'}
            </button>

            {([15, 20] as const).map((mins) => (
              <button
                key={mins}
                type="button"
                disabled={saving}
                onClick={() =>
                  patchPreferences({ followup_delay_minutes: mins }, `Set return window to ${mins} min.`)
                }
                className={`px-3 py-1 rounded-[6px] border font-semibold ${
                  preferences.followup_delay_minutes === mins
                    ? 'bg-[#26352b] text-[#efe8d6] border-[#c78d62]'
                    : 'bg-[#1f2a22] text-[#b9bfa9] border-[rgba(239,232,214,0.14)]'
                }`}
              >
                After {mins} min
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 3: Exclusions & Disliked / Uncomfortable Experiences */}
      <section aria-label="Dislikes and exclusions" className="forest-glass p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#efe8d6]">
          Disliked or Explicitly Excluded Strategies
        </h2>
        <p className="text-xs text-[#b9bfa9]">
          Explicit exclusions override any positive past scores. Mindora will not recommend excluded types or activities.
        </p>

        <div className="space-y-2 text-xs">
          <span className="block font-semibold text-[#efe8d6]">Excluded exercise categories:</span>
          <div className="flex flex-wrap gap-2">
            {ACTIVITY_TYPES.map((type) => {
              const isExcluded = preferences.excluded_types.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  disabled={saving}
                  aria-pressed={isExcluded}
                  onClick={() => {
                    const nextTypes = isExcluded
                      ? preferences.excluded_types.filter((t) => t !== type)
                      : [...preferences.excluded_types, type];
                    patchPreferences({ excluded_types: nextTypes }, `Updated ${TYPE_LABELS[type]} exclusion.`);
                  }}
                  className={`px-3 py-1 rounded-[6px] border font-semibold ${
                    isExcluded
                      ? 'bg-[#3b211b] text-[#efe8d6] border-[#b5653a]/60'
                      : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.18)]'
                  }`}
                >
                  {isExcluded ? `Excluded: ${TYPE_LABELS[type]}` : `Allow ${TYPE_LABELS[type]}`}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs pt-2 border-t border-[rgba(239,232,214,0.14)]">
          <label htmlFor="exclude-act-select" className="font-semibold text-[#efe8d6]">
            Exclude specific exercise:
          </label>
          <select
            id="exclude-act-select"
            value={selectedAddExclude}
            onChange={(e) => setSelectedAddExclude(e.target.value)}
            className="px-3 py-1.5 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.22)] text-xs text-[#efe8d6]"
          >
            {catalog.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={saving || preferences.excluded_activity_ids.includes(selectedAddExclude)}
            onClick={() =>
              patchPreferences(
                { excluded_activity_ids: [...preferences.excluded_activity_ids, selectedAddExclude] },
                'Excluded activity from automatic recommendations.'
              )
            }
            className="px-3 py-1.5 rounded-[7px] bg-[#7b3121] hover:bg-[#943c29] border border-[#b5653a]/50 text-[#efe8d6] font-semibold disabled:opacity-40"
          >
            Exclude
          </button>
        </div>

        {(preferences.excluded_activity_ids.length > 0 || negativeExperiences.length > 0) && (
          <div className="space-y-2 pt-2">
            {preferences.excluded_activity_ids.map((id) => {
              const act = catalog.find((a) => a.id === id);
              return (
                <div
                  key={id}
                  className="rounded-[8px] bg-[#33241d] border border-[#b5653a]/40 px-3 py-2 flex items-center justify-between text-xs text-[#efe8d6]"
                >
                  <span>Excluded: {act?.title || id}</span>
                  <button
                    type="button"
                    onClick={() =>
                      patchPreferences(
                        {
                          excluded_activity_ids: preferences.excluded_activity_ids.filter(
                            (e) => e !== id
                          ),
                        },
                        `Re-allowed ${act?.title || id}.`
                      )
                    }
                    className="underline font-semibold"
                  >
                    Re-allow
                  </button>
                </div>
              );
            })}

            {negativeExperiences.map((neg) => (
              <div
                key={`neg-${neg.activity_id}`}
                className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] px-3 py-2 text-xs text-[#efe8d6]/90"
              >
                {neg.pattern_text}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 4: Reminders & Proactive Follow-Up Configuration */}
      <section
        id="reminders"
        aria-label="Reminders and follow-up settings"
        className="forest-glass p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#efe8d6]">
              Reminders &amp; Proactive Follow-Ups
            </h2>
            <p className="text-xs text-[#b9bfa9]">
              Covers completed exercises, upcoming Prepare Me events, Morning Brief, and optional post-event reflections.
            </p>
          </div>
          {remindersData && (
            <button
              type="button"
              disabled={saving}
              aria-pressed={remindersData.preferences.reminders_enabled}
              onClick={() =>
                patchReminderPrefs(
                  { reminders_enabled: !remindersData.preferences.reminders_enabled },
                  remindersData.preferences.reminders_enabled
                    ? 'In-app reminders disabled.'
                    : 'In-app reminders enabled.'
                )
              }
              className={`px-3.5 py-1.5 rounded-[7px] border text-xs font-semibold ${
                remindersData.preferences.reminders_enabled
                  ? 'bg-[#964f29] text-[#efe8d6] border-[#b5653a]'
                  : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.18)]'
              }`}
            >
              {remindersData.preferences.reminders_enabled ? 'Reminders: On' : 'Reminders: Off'}
            </button>
          )}
        </div>

        {remindersData && (
          <div className="space-y-4 text-xs">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="morning-brief-hour" className="block font-semibold text-[#efe8d6]">
                  Morning Brief reminder hour
                </label>
                <select
                  id="morning-brief-hour"
                  disabled={saving}
                  value={remindersData.preferences.morning_brief_hour}
                  onChange={(e) =>
                    patchReminderPrefs(
                      { morning_brief_hour: Number(e.target.value) },
                      'Updated Morning Brief reminder time.'
                    )
                  }
                  className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.22)] text-[#efe8d6]"
                >
                  {[6, 7, 8, 9, 10, 11].map((h) => (
                    <option key={h} value={h}>
                      {h}:00 AM
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="event-lead-mins" className="block font-semibold text-[#efe8d6]">
                  Upcoming event reminder lead time
                </label>
                <select
                  id="event-lead-mins"
                  disabled={saving}
                  value={remindersData.preferences.event_reminder_minutes_before}
                  onChange={(e) =>
                    patchReminderPrefs(
                      { event_reminder_minutes_before: Number(e.target.value) },
                      'Updated upcoming event reminder timing.'
                    )
                  }
                  className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.22)] text-[#efe8d6]"
                >
                  <option value={30}>30 minutes before</option>
                  <option value={60}>1 hour before</option>
                  <option value={120}>2 hours before</option>
                  <option value={240}>4 hours before</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[rgba(239,232,214,0.14)]">
              <div className="text-[#b9bfa9] max-w-md">
                In-app reminders work via local due-time records while Mindora is open. Optional browser alerts never show sensitive concern text and do not fire while the app is closed.
              </div>
              <button
                type="button"
                disabled={saving}
                aria-pressed={remindersData.preferences.browser_notifications_enabled}
                onClick={handleToggleBrowserAlerts}
                className={`px-3 py-1.5 rounded-[7px] border font-semibold ${
                  remindersData.preferences.browser_notifications_enabled
                    ? 'bg-[#2a3a2f] text-[#8aa66b] border-[#6b8f4e]'
                    : 'bg-[#1f2a22] text-[#efe8d6] border-[rgba(239,232,214,0.18)]'
                }`}
              >
                {remindersData.preferences.browser_notifications_enabled
                  ? '✓ Browser Alerts On'
                  : 'Enable Browser Alerts'}
              </button>
            </div>

            {remindersData.reminders.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[rgba(239,232,214,0.14)]">
                <span className="block font-semibold text-[#efe8d6]">Pending reminders</span>
                {remindersData.reminders.map((rem) => (
                  <div
                    key={rem.id}
                    className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-[#efe8d6]">{rem.title}</div>
                      <div className="text-[11px] text-[#b9bfa9]">
                        Due: {new Date(rem.due_at).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleReminderItemAction('postpone', rem.id)}
                        className="earthy-btn-secondary px-2.5 py-1 text-xs"
                      >
                        Postpone +30m
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReminderItemAction('dismiss', rem.id)}
                        className="px-2.5 py-1 rounded-[6px] bg-[#26352b] text-[#b9bfa9] border border-[rgba(239,232,214,0.14)]"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReminderItemAction('delete', rem.id)}
                        className="px-2.5 py-1 rounded-[6px] bg-[#7b3121] text-[#efe8d6]"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <HumanSupportCard />

      {/* Section 5: Privacy, Reset, Export & Deletion Controls */}
      <section aria-label="Playbook controls" className="forest-glass p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-[#efe8d6]">Your Data &amp; Controls</h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              handleAction(
                { action: 'reset_learned' },
                'Learned feedback weights reset to neutral baseline.'
              )
            }
            className="earthy-btn-secondary px-4 py-2 text-xs"
          >
            Reset Learned Preferences
          </button>

          <button
            type="button"
            onClick={handleExportData}
            className="earthy-btn-primary px-4 py-2 text-xs"
          >
            Export My Playbook (JSON)
          </button>

          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="px-4 py-2 rounded-[7px] bg-[#7b3121] hover:bg-[#943c29] border border-[#b5653a]/50 text-xs font-semibold text-[#efe8d6]"
          >
            Delete All Data
          </button>
        </div>
      </section>

      {showDeleteConfirm && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-[#121914]/85 flex items-center justify-center p-4">
          <div className="bg-[#26352b] border border-[rgba(239,232,214,0.24)] rounded-[12px] p-6 max-w-sm w-full space-y-4 shadow-xl text-[#efe8d6]">
            <h3 className="font-display text-lg font-bold">Delete all Mindora data?</h3>
            <p className="text-sm text-[#b9bfa9]">
              This permanently erases your check-ins, sessions, feedback, journal notes, and playbook preferences for this browser session.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="earthy-btn-secondary flex-1 py-2.5 px-4 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleDeleteAll}
                className="flex-1 py-2.5 px-4 rounded-[8px] bg-[#8c3825] hover:bg-[#a6442e] text-[#efe8d6] text-sm font-semibold"
              >
                Delete Everything
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
