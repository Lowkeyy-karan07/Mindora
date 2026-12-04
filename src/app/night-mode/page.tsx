'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SafetyScreen } from '@/components/SafetyScreen';
import { NightConcernPreparationResult } from '@/lib/night-mode';

export default function NightModePage() {
  const router = useRouter();
  const [concern, setConcern] = useState('');
  const [step, setStep] = useState<'input' | 'review' | 'done'>('input');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [safetyTriggered, setSafetyTriggered] = useState(false);
  const [urgentNotice, setUrgentNotice] = useState<string | null>(null);

  const [prep, setPrep] = useState<NightConcernPreparationResult | null>(null);
  const [editableSummary, setEditableSummary] = useState('');
  const [editableNextStep, setEditableNextStep] = useState('');
  const [parkedSaved, setParkedSaved] = useState(false);

  // Optional sleep schedule opt-in settings
  const [showSchedule, setShowSchedule] = useState(false);
  const [sleepStart, setSleepStart] = useState<number>(22);
  const [sleepEnd, setSleepEnd] = useState<number>(6);
  const [autoSuggest, setAutoSuggest] = useState(false);

  useEffect(() => {
    fetch('/api/night-mode')
      .then((r) => r.json())
      .then((d) => {
        if (d?.preferences) {
          if (typeof d.preferences.sleep_start_hour === 'number') {
            setSleepStart(d.preferences.sleep_start_hour);
          }
          if (typeof d.preferences.sleep_end_hour === 'number') {
            setSleepEnd(d.preferences.sleep_end_hour);
          }
          setAutoSuggest(Boolean(d.preferences.night_auto_suggest));
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveSchedule = async () => {
    try {
      await fetch('/api/night-mode', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sleep_start_hour: sleepStart,
          sleep_end_hour: sleepEnd,
          night_auto_suggest: autoSuggest,
        }),
      });
      setShowSchedule(false);
    } catch {
      // Ignore quietly in low-stimulation mode
    }
  };

  const handleExtractConcern = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concern.trim() || loading) return;

    try {
      setLoading(true);
      setError(null);
      setUrgentNotice(null);

      const res = await fetch('/api/night-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'extract', concern: concern.trim(), mood: 'Anxious' }),
      });
      if (!res.ok) throw new Error('Could not review note right now');
      const data = (await res.json()) as NightConcernPreparationResult;

      if (data.safety) {
        setSafetyTriggered(true);
        return;
      }

      if (data.urgentOrUnsafe) {
        setUrgentNotice(
          data.urgentReason ||
            'Urgent or safety-sensitive situations should not be deferred until morning.'
        );
        return;
      }

      setPrep(data);
      setEditableSummary(data.proposed_summary || concern.trim().slice(0, 160));
      setEditableNextStep(data.proposed_next_step || '');
      setStep('review');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const handleParkThought = async () => {
    if (!prep || !editableSummary.trim() || loading) return;
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/night-mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'park',
          raw_concern: prep.raw_concern,
          approved_summary: editableSummary.trim(),
          saved_context: prep.proposed_context,
          next_step: editableNextStep.trim() || null,
        }),
      });
      const data = await res.json();
      if (data.safety) {
        setSafetyTriggered(true);
        return;
      }
      if (data.urgentOrUnsafe) {
        setUrgentNotice(data.error || 'Cannot park urgent situations.');
        return;
      }
      setParkedSaved(true);
      setStep('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not park thought');
    } finally {
      setLoading(false);
    }
  };

  const handleStartWindDown = async () => {
    if (!prep?.wind_down_activity) return;
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activityId: prep.wind_down_activity.id }),
      });
      const data = await res.json();
      if (data.session?.id) {
        router.push(`/activity/${data.session.id}`);
      }
    } catch {
      // Quiet failure
    }
  };

  if (safetyTriggered) {
    return (
      <SafetyScreen
        onBack={() => {
          setSafetyTriggered(false);
          setConcern('');
          setStep('input');
        }}
      />
    );
  }

  return (
    <div className="mindora-night-dim p-5 sm:p-7 space-y-5 max-w-xl mx-auto">
      {/* Minimal Header + Easy Exit */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#d5ede3]">Night Mode</h1>
          <p className="text-xs text-[#a7c4b8]">
            Dim, low-stimulation space for nonurgent nighttime worries.
          </p>
        </div>
        <Link
          href="/"
          className="px-3.5 py-1.5 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold text-[#d5ede3]"
        >
          Exit Night Mode
        </Link>
      </div>

      <p className="text-[11px] text-[#a7c4b8]">
        Thought Parking helps organize nonurgent worries for tomorrow. It does not treat insomnia or clinical sleep conditions.
      </p>

      {urgentNotice && (
        <div role="alert" className="rounded-2xl bg-rose-500/20 border border-rose-300/40 p-4 text-xs text-rose-100 space-y-2">
          <div className="font-bold">Urgent / Safety Notice</div>
          <p>{urgentNotice}</p>
          <p>Reach out to a trusted person or local urgent support services rather than parking this for morning.</p>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl bg-rose-500/20 border border-rose-300/40 p-3 text-xs text-rose-100">
          {error}
        </div>
      )}

      {/* Step 1: Enter nonurgent concern */}
      {step === 'input' && (
        <form onSubmit={handleExtractConcern} autoComplete="off" className="space-y-4">
          <label htmlFor="night-concern-input" className="block text-sm font-semibold text-[#ecfdf5]">
            What is keeping your mind busy tonight?
          </label>
          <textarea
            id="night-concern-input"
            name="night-concern"
            autoComplete="off"
            rows={3}
            maxLength={800}
            value={concern}
            onChange={(e) => setConcern(e.target.value)}
            placeholder="One or two short lines (e.g., Nervous about tomorrow's presentation)..."
            className="w-full px-3.5 py-2.5 rounded-2xl border border-white/15 bg-[#020806]/80 text-sm text-[#ecfdf5] placeholder:text-[#a7c4b8]/60 focus:outline-none focus:ring-2 focus:ring-[#6ee7b7]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSchedule((s) => !s)}
              className="text-xs text-[#a7c4b8] underline"
            >
              {showSchedule ? 'Hide sleep schedule' : 'Sleep schedule preferences'}
            </button>

            <button
              type="submit"
              disabled={!concern.trim() || loading}
              className="px-5 py-2 rounded-full bg-[#6ee7b7]/25 hover:bg-[#6ee7b7]/40 border border-[#6ee7b7]/45 text-xs font-bold text-[#ecfdf5] disabled:opacity-40"
            >
              {loading ? 'Preparing...' : 'Continue →'}
            </button>
          </div>

          {showSchedule && (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 text-xs space-y-2.5 text-[#d5ede3]">
              <div className="font-bold">Optional sleep schedule (auto-suggest only)</div>
              <div className="flex flex-wrap gap-3 items-center">
                <label className="flex items-center gap-1.5">
                  <span>Start hour:</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={sleepStart}
                    onChange={(e) => setSleepStart(Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded bg-[#020806] border border-white/20 text-[#ecfdf5]"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span>End hour:</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={sleepEnd}
                    onChange={(e) => setSleepEnd(Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded bg-[#020806] border border-white/20 text-[#ecfdf5]"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={autoSuggest}
                  onChange={(e) => setAutoSuggest(e.target.checked)}
                />
                <span>Suggest Night Mode on check-in page during these hours</span>
              </label>
              <button
                type="button"
                onClick={handleSaveSchedule}
                className="px-3.5 py-1 rounded-full bg-[#6ee7b7]/20 border border-[#6ee7b7]/35 font-bold"
              >
                Save schedule
              </button>
            </div>
          )}
        </form>
      )}

      {/* Step 2: Review & approve summary + choose whether to park */}
      {step === 'review' && prep && (
        <div className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="night-approved-summary" className="block text-xs font-bold text-[#6ee7b7]">
              Review &amp; edit summary before parking ({prep.by === 'ai' ? 'AI draft' : 'Manual draft'})
            </label>
            <textarea
              id="night-approved-summary"
              rows={2}
              maxLength={400}
              value={editableSummary}
              onChange={(e) => setEditableSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#020806]/80 border border-white/15 text-sm text-[#ecfdf5]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="night-next-step" className="block text-xs text-[#a7c4b8]">
              Optional manageable morning step
            </label>
            <input
              id="night-next-step"
              type="text"
              autoComplete="off"
              maxLength={260}
              value={editableNextStep}
              onChange={(e) => setEditableNextStep(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-[#020806]/80 border border-white/15 text-xs text-[#ecfdf5]"
            />
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={!editableSummary.trim() || loading}
              onClick={handleParkThought}
              className="px-5 py-2 rounded-full bg-[#6ee7b7] text-[#041410] font-extrabold text-xs"
            >
              Approve &amp; Park for Morning
            </button>
            <button
              type="button"
              onClick={() => {
                setParkedSaved(false);
                setStep('done');
              }}
              className="px-4 py-2 rounded-full border border-white/15 bg-white/5 text-xs text-[#d5ede3]"
            >
              Skip saving &amp; wind down
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Conclude calmly with one short quiet wind-down option */}
      {step === 'done' && prep && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white/[0.04] border border-white/15 p-4 text-xs text-[#d5ede3] space-y-1">
            <div className="font-bold text-[#ecfdf5]">
              {parkedSaved ? 'Safely parked for your Morning Brief.' : 'Set down for tonight.'}
            </div>
            <p className="text-[#a7c4b8]">
              No more screen planning needed tonight. Rest gently.
            </p>
          </div>

          {prep.wind_down_activity && (
            <div className="rounded-2xl bg-white/[0.05] border border-white/15 p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#6ee7b7]">
                Optional quiet wind-down ({prep.wind_down_activity.duration_minutes} min)
              </div>
              <div className="text-base font-extrabold text-[#ecfdf5]">
                {prep.wind_down_activity.title}
              </div>
              {prep.wind_down_reason && (
                <p className="text-xs text-[#a7c4b8]">{prep.wind_down_reason}</p>
              )}
              <button
                type="button"
                onClick={handleStartWindDown}
                className="px-4 py-2 rounded-full bg-[#6ee7b7]/25 hover:bg-[#6ee7b7]/40 border border-[#6ee7b7]/40 text-xs font-bold text-[#ecfdf5]"
              >
                Start quiet practice →
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
            <Link href="/morning-brief" className="text-[#a7c4b8] underline">
              View Morning Brief
            </Link>
            <Link href="/" className="text-[#d5ede3] font-bold">
              Done for tonight
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
