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
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[rgba(239,232,214,0.14)]">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#efe8d6]">Night Mode</h1>
          <p className="text-xs text-[#b9bfa9]">
            Dim, low-stimulation space for nonurgent nighttime worries.
          </p>
        </div>
        <Link
          href="/"
          className="earthy-btn-secondary px-3.5 py-1.5 text-xs"
        >
          Exit Night Mode
        </Link>
      </div>

      <p className="text-[11px] text-[#b9bfa9]">
        Thought Parking helps organize nonurgent worries for tomorrow. It does not treat insomnia or clinical sleep conditions.
      </p>

      {urgentNotice && (
        <div role="alert" className="rounded-[10px] bg-[#3b211b] border border-[#b5653a]/55 p-4 text-xs text-[#efe8d6] space-y-2">
          <div className="font-bold">Urgent / Safety Notice</div>
          <p>{urgentNotice}</p>
          <p>Reach out to a trusted person or local urgent support services rather than parking this for morning.</p>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-[8px] bg-[#3b211b] border border-[#b5653a]/55 p-3 text-xs text-[#efe8d6]">
          {error}
        </div>
      )}

      {/* Step 1: Enter nonurgent concern */}
      {step === 'input' && (
        <form onSubmit={handleExtractConcern} autoComplete="off" className="space-y-4">
          <label htmlFor="night-concern-input" className="block text-sm font-semibold text-[#efe8d6]">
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
            className="w-full px-3.5 py-2.5 rounded-[9px] border border-[rgba(239,232,214,0.18)] bg-[#141c17] text-sm text-[#efe8d6] placeholder:text-[#b9bfa9]/65 focus:outline-none focus:ring-2 focus:ring-[#c9a227]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSchedule((s) => !s)}
              className="text-xs text-[#b9bfa9] hover:text-[#efe8d6] underline"
            >
              {showSchedule ? 'Hide sleep schedule' : 'Sleep schedule preferences'}
            </button>

            <button
              type="submit"
              disabled={!concern.trim() || loading}
              className="earthy-btn-primary px-5 py-2 text-xs disabled:opacity-40"
            >
              {loading ? 'Preparing...' : 'Continue →'}
            </button>
          </div>

          {showSchedule && (
            <div className="rounded-[9px] bg-[#141c17] border border-[rgba(239,232,214,0.14)] p-3.5 text-xs space-y-2.5 text-[#efe8d6]">
              <div className="font-semibold">Optional sleep schedule (auto-suggest only)</div>
              <div className="flex flex-wrap gap-3 items-center">
                <label className="flex items-center gap-1.5">
                  <span>Start hour:</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={sleepStart}
                    onChange={(e) => setSleepStart(Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded-[5px] bg-[#1f2a22] border border-[rgba(239,232,214,0.22)] text-[#efe8d6]"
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
                    className="w-16 px-2 py-1 rounded-[5px] bg-[#1f2a22] border border-[rgba(239,232,214,0.22)] text-[#efe8d6]"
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
                className="earthy-btn-secondary px-3.5 py-1.5 text-xs"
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
            <label htmlFor="night-approved-summary" className="block text-xs font-semibold text-[#c78d62]">
              Review &amp; edit summary before parking ({prep.by === 'ai' ? 'AI draft' : 'Manual draft'})
            </label>
            <textarea
              id="night-approved-summary"
              rows={2}
              maxLength={400}
              value={editableSummary}
              onChange={(e) => setEditableSummary(e.target.value)}
              className="w-full px-3 py-2 rounded-[8px] bg-[#141c17] border border-[rgba(239,232,214,0.18)] text-sm text-[#efe8d6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="night-next-step" className="block text-xs text-[#b9bfa9]">
              Optional manageable morning step
            </label>
            <input
              id="night-next-step"
              type="text"
              autoComplete="off"
              maxLength={260}
              value={editableNextStep}
              onChange={(e) => setEditableNextStep(e.target.value)}
              className="w-full px-3 py-2 rounded-[8px] bg-[#141c17] border border-[rgba(239,232,214,0.18)] text-xs text-[#efe8d6]"
            />
          </div>

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={!editableSummary.trim() || loading}
              onClick={handleParkThought}
              className="earthy-btn-primary px-5 py-2 text-xs"
            >
              Approve &amp; Park for Morning
            </button>
            <button
              type="button"
              onClick={() => {
                setParkedSaved(false);
                setStep('done');
              }}
              className="earthy-btn-secondary px-4 py-2 text-xs"
            >
              Skip saving &amp; wind down
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Conclude calmly with one short quiet wind-down option */}
      {step === 'done' && prep && (
        <div className="space-y-4">
          <div className="rounded-[9px] bg-[#141c17] border border-[rgba(239,232,214,0.16)] p-4 text-xs text-[#efe8d6] space-y-1">
            <div className="font-semibold text-[#efe8d6]">
              {parkedSaved ? 'Safely parked for your Morning Brief.' : 'Set down for tonight.'}
            </div>
            <p className="text-[#b9bfa9]">
              No more screen planning needed tonight. Rest gently.
            </p>
          </div>

          {prep.wind_down_activity && (
            <div className="rounded-[9px] bg-[#1f2a22] border border-[rgba(239,232,214,0.18)] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#8aa66b]">
                Optional quiet wind-down ({prep.wind_down_activity.duration_minutes} min)
              </div>
              <div className="font-display text-base font-bold text-[#efe8d6]">
                {prep.wind_down_activity.title}
              </div>
              {prep.wind_down_reason && (
                <p className="text-xs text-[#b9bfa9]">{prep.wind_down_reason}</p>
              )}
              <button
                type="button"
                onClick={handleStartWindDown}
                className="earthy-btn-secondary px-4 py-2 text-xs"
              >
                Start quiet practice →
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
            <Link href="/morning-brief" className="text-[#b9bfa9] hover:text-[#efe8d6] underline">
              View Morning Brief
            </Link>
            <Link href="/" className="text-[#efe8d6] font-semibold">
              Done for tonight
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
