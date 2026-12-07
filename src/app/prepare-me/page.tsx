'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SafetyScreen } from '@/components/SafetyScreen';
import {
  PREPARE_EVENT_TYPES,
  PracticeIntensity,
  PrepareEvent,
  PrepareEventType,
  Rating,
} from '@/types';

const EVENT_TYPE_LABELS: Record<PrepareEventType, string> = {
  viva: 'Viva / Oral Exam',
  interview: 'Interview',
  presentation: 'Presentation',
  difficult_conversation: 'Difficult Conversation',
  social_gathering: 'Social Gathering',
  workplace_discussion: 'Workplace Discussion',
  other: 'Other Event',
};

export default function PrepareMePage() {
  const router = useRouter();
  const [events, setEvents] = useState<PrepareEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [safetyTriggered, setSafetyTriggered] = useState(false);
  const [blockedReason, setBlockedReason] = useState<string | null>(null);

  // Create form state
  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<PrepareEventType>('viva');
  const [eventDatetime, setEventDatetime] = useState('');
  const [mainConcern, setMainConcern] = useState('');
  const [preparationGoal, setPreparationGoal] = useState('');
  const [intensity, setIntensity] = useState<PracticeIntensity>('gentle');
  const [maxTurns, setMaxTurns] = useState<number>(2);
  const [availableMinutes, setAvailableMinutes] = useState<string>('');

  // Active rehearsal state
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [currentPrompt, setCurrentPrompt] = useState<string>('');
  const [practiceResponse, setPracticeResponse] = useState<string>('');

  // Post-event feedback draft per event
  const [postRatings, setPostRatings] = useState<Record<string, Rating>>({});
  const [postChanges, setPostChanges] = useState<Record<string, string>>({});
  const [postUncomfortable, setPostUncomfortable] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    async function loadEvents() {
      try {
        const res = await fetch('/api/prepare-me');
        if (!res.ok) throw new Error('Could not load Prepare Me events');
        const data = await res.json();
        if (!cancelled) {
          setEvents(data.events || []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Load failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadEvents();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeEvent = events.find((e) => e.id === activeEventId) || null;

  const upsertEvent = (updated: PrepareEvent) => {
    setEvents((prev) => {
      const exists = prev.some((e) => e.id === updated.id);
      return exists ? prev.map((e) => (e.id === updated.id ? updated : e)) : [updated, ...prev];
    });
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !mainConcern.trim() || !preparationGoal.trim() || busy) return;

    try {
      setBusy(true);
      setError(null);
      setBlockedReason(null);

      const res = await fetch('/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          title: title.trim(),
          event_type: eventType,
          event_datetime: eventDatetime.trim() || null,
          main_concern: mainConcern.trim(),
          preparation_goal: preparationGoal.trim(),
          practice_intensity: intensity,
          max_turns: maxTurns,
          ...(availableMinutes ? { available_minutes: Number(availableMinutes) } : {}),
        }),
      });
      const data = await res.json();
      if (data.safety) {
        setSafetyTriggered(true);
        return;
      }
      if (data.blocked) {
        setBlockedReason(data.reason || 'This scenario cannot be rehearsed here.');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not create event');

      upsertEvent(data.event);
      setActiveEventId(data.event.id);
      setCurrentPrompt(data.scenario_prompt || '');
      setPracticeResponse('');
      setTitle('');
      setMainConcern('');
      setPreparationGoal('');
      setEventDatetime('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePracticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEvent || !practiceResponse.trim() || busy) return;

    try {
      setBusy(true);
      setError(null);
      const res = await fetch('/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'practice',
          eventId: activeEvent.id,
          scenario_prompt: currentPrompt,
          user_response: practiceResponse.trim(),
          ...(availableMinutes ? { available_minutes: Number(availableMinutes) } : {}),
        }),
      });
      const data = await res.json();
      if (data.safety) {
        setSafetyTriggered(true);
        return;
      }
      if (data.blocked) {
        setBlockedReason(data.reason);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Rehearsal failed');

      upsertEvent(data.event);
      setPracticeResponse('');
      setCurrentPrompt(data.next_scenario_prompt || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not evaluate response');
    } finally {
      setBusy(false);
    }
  };

  const handleSessionControl = async (action: 'pause' | 'skip' | 'stop') => {
    if (!activeEvent || busy) return;
    try {
      setBusy(true);
      const res = await fetch('/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, eventId: activeEvent.id }),
      });
      const data = await res.json();
      if (data.event) {
        upsertEvent(data.event);
      }
      if (action === 'skip' && data.next_scenario_prompt) {
        setCurrentPrompt(data.next_scenario_prompt);
      }
      if (action === 'pause' || action === 'stop') {
        setActiveEventId(null);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStartBeforeActivity = async (activityId: string) => {
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activityId }),
      });
      const data = await res.json();
      if (data.session?.id) {
        router.push(`/activity/${data.session.id}`);
      }
    } catch {
      setError('Could not launch activity');
    }
  };

  const handlePostFeedback = async (ev: PrepareEvent) => {
    const rating = postRatings[ev.id] || 'yes';
    try {
      setBusy(true);
      const res = await fetch('/api/prepare-me', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'post_feedback',
          eventId: ev.id,
          useful_rating: rating,
          strategy_helped: ev.coping_card?.before_activity_title || null,
          uncomfortable: Boolean(postUncomfortable[ev.id]),
          change_next_time: postChanges[ev.id]?.trim() || null,
        }),
      });
      const data = await res.json();
      if (data.safety) {
        setSafetyTriggered(true);
        return;
      }
      if (data.event) upsertEvent(data.event);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvent = async (id: string) => {
    try {
      setBusy(true);
      const res = await fetch(`/api/prepare-me?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setEvents((prev) => prev.filter((e) => e.id !== id));
        if (activeEventId === id) setActiveEventId(null);
      }
    } finally {
      setBusy(false);
    }
  };

  if (safetyTriggered) {
    return (
      <SafetyScreen
        onBack={() => {
          setSafetyTriggered(false);
          setActiveEventId(null);
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-12 mindora-page-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[rgba(239,232,214,0.16)]">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#efe8d6]">
            Prepare Me
          </h1>
          <p className="text-sm text-[#b9bfa9]">
            Gentle, bounded rehearsal and Before / During / After coping cards for upcoming everyday events.
          </p>
        </div>

        <Link
          href="/"
          className="earthy-btn-secondary px-4 py-2 text-xs self-start"
        >
          ← Back to Check-in
        </Link>
      </div>

      {/* Safety boundary disclosure */}
      <div className="forest-glass p-4 border border-[rgba(239,232,214,0.16)] text-xs text-[#efe8d6]/85 leading-relaxed">
        Prepare Me is for everyday low-risk events (exams, interviews, talks, work discussions). It does not predict how others will react, provide clinical trauma treatment, or encourage hostile confrontation.
      </div>

      {blockedReason && (
        <div role="alert" className="rounded-[10px] bg-[#3b211b] border border-[#b5653a]/55 p-4 text-xs text-[#efe8d6] space-y-2">
          <div className="font-bold">Outside safe rehearsal scope</div>
          <p>{blockedReason}</p>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-[8px] bg-[#3b211b] border border-[#b5653a]/55 p-3 text-xs text-[#efe8d6]">
          {error}
        </div>
      )}

      {/* Guided Rehearsal Active Session */}
      {activeEvent && (
        <section aria-label="Guided rehearsal" className="forest-glass-strong p-5 sm:p-6 space-y-4 border-[#b5653a]/55">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#c78d62]">
                Guided practice • {activeEvent.practice_intensity} intensity
              </span>
              <h2 className="font-display text-lg font-bold text-[#efe8d6]">{activeEvent.title}</h2>
            </div>
            <span className="text-xs font-semibold text-[#b9bfa9]">
              Turn {Math.min(activeEvent.turns_completed + 1, activeEvent.max_turns)} of {activeEvent.max_turns}
            </span>
          </div>

          {activeEvent.turns.map((turn) => (
            <div key={turn.turn_number} className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-4 space-y-2 text-xs">
              <div className="text-[#b9bfa9]"><strong>Turn {turn.turn_number} prompt:</strong> {turn.scenario_prompt}</div>
              <div className="text-[#efe8d6]"><strong>Your practice:</strong> {turn.user_practice_response}</div>
              <div className="earthy-paper-card p-3 space-y-1 text-[#2b2a22]">
                <p><strong className="text-[#7a3f20]">Compassionate note:</strong> {turn.compassionate_feedback}</p>
                <p><strong>Regulation:</strong> {turn.regulation_tip}</p>
                <p><strong>Communication:</strong> {turn.communication_tip}</p>
                <p><strong>Next step:</strong> {turn.next_step}</p>
              </div>
            </div>
          ))}

          {activeEvent.turns_completed < activeEvent.max_turns && currentPrompt ? (
            <form onSubmit={handlePracticeSubmit} autoComplete="off" className="space-y-3">
              <div className="earthy-paper-card p-4 text-sm text-[#2b2a22]">
                <strong className="block text-xs text-[#7a3f20] mb-1">Simulated Situation:</strong>
                {currentPrompt}
              </div>

              <label htmlFor="practice-response" className="sr-only">
                Practice response
              </label>
              <textarea
                id="practice-response"
                autoComplete="off"
                rows={3}
                maxLength={800}
                value={practiceResponse}
                onChange={(e) => setPracticeResponse(e.target.value)}
                placeholder="Type how you might pause or respond calmly..."
                className="earthy-paper-input w-full px-3.5 py-2.5 text-sm"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSessionControl('pause')}
                    className="earthy-btn-secondary px-3.5 py-1.5 text-xs"
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSessionControl('skip')}
                    className="earthy-btn-secondary px-3.5 py-1.5 text-xs"
                  >
                    Skip Turn
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSessionControl('stop')}
                    className="px-3.5 py-1.5 rounded-[7px] border border-[#b5653a]/60 bg-[#3b211b] text-xs font-semibold text-[#efe8d6]"
                  >
                    Stop
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!practiceResponse.trim() || busy}
                  className="earthy-btn-primary px-5 py-2 text-xs sm:text-sm disabled:opacity-45"
                >
                  {busy ? 'Reflecting...' : 'Practice Response →'}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex justify-between items-center text-xs pt-2">
              <span className="text-[#8aa66b] font-semibold">
                Practice complete — your coping card is saved below.
              </span>
              <button
                type="button"
                onClick={() => setActiveEventId(null)}
                className="earthy-btn-secondary px-4 py-1.5 text-xs"
              >
                Close Practice
              </button>
            </div>
          )}
        </section>
      )}

      {/* Lightweight Event Creator */}
      <form onSubmit={handleCreateEvent} autoComplete="off" className="forest-glass p-5 sm:p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#efe8d6]">Prepare for an upcoming event</h2>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-semibold text-[#efe8d6] block">Event title *</span>
            <input
              type="text"
              required
              autoComplete="off"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Biology Thesis Viva"
              className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-sm text-[#efe8d6] placeholder:text-[#b9bfa9]/60"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-[#efe8d6] block">Event type</span>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as PrepareEventType)}
              className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-sm text-[#efe8d6]"
            >
              {PREPARE_EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {EVENT_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-semibold text-[#efe8d6] block">Main concern *</span>
            <input
              type="text"
              required
              autoComplete="off"
              maxLength={400}
              value={mainConcern}
              onChange={(e) => setMainConcern(e.target.value)}
              placeholder="e.g., Panicking if asked a question I cannot answer"
              className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-sm text-[#efe8d6] placeholder:text-[#b9bfa9]/60"
            />
          </label>

          <label className="space-y-1 block">
            <span className="font-semibold text-[#efe8d6] block">Preparation goal *</span>
            <input
              type="text"
              required
              autoComplete="off"
              maxLength={250}
              value={preparationGoal}
              onChange={(e) => setPreparationGoal(e.target.value)}
              placeholder="e.g., Stay calm, pause before answering honestly"
              className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-sm text-[#efe8d6] placeholder:text-[#b9bfa9]/60"
            />
          </label>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="text-[#b9bfa9] block">Date &amp; time (optional)</span>
            <input
              type="text"
              autoComplete="off"
              maxLength={60}
              value={eventDatetime}
              onChange={(e) => setEventDatetime(e.target.value)}
              placeholder="e.g., Tomorrow 10:00 AM"
              className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-xs text-[#efe8d6] placeholder:text-[#b9bfa9]/60"
            />
          </label>

          <label className="space-y-1 block">
            <span className="text-[#b9bfa9] block">Practice intensity</span>
            <select
              value={intensity}
              onChange={(e) => setIntensity(e.target.value as PracticeIntensity)}
              className="w-full px-3 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-xs text-[#efe8d6]"
            >
              <option value="gentle">Gentle (slow &amp; grounding-first)</option>
              <option value="moderate">Moderate (realistic follow-up)</option>
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 block">
              <span className="text-[#b9bfa9] block">Max turns</span>
              <select
                value={maxTurns}
                onChange={(e) => setMaxTurns(Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-xs text-[#efe8d6]"
              >
                <option value={1}>1 turn</option>
                <option value={2}>2 turns</option>
                <option value={3}>3 turns</option>
              </select>
            </label>
            <label className="space-y-1 block">
              <span className="text-[#b9bfa9] block">Time cap (m)</span>
              <input
                type="number"
                min={1}
                max={30}
                value={availableMinutes}
                onChange={(e) => setAvailableMinutes(e.target.value)}
                placeholder="Any"
                className="w-full px-2.5 py-2 rounded-[7px] bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-xs text-[#efe8d6] placeholder:text-[#b9bfa9]/60"
              />
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={!title.trim() || !mainConcern.trim() || !preparationGoal.trim() || busy}
          className="earthy-btn-primary px-6 py-2.5 text-sm disabled:opacity-45"
        >
          {busy ? 'Creating...' : 'Create Event & Start Practice →'}
        </button>
      </form>

      {/* Saved Coping Cards & Event History */}
      <section aria-label="Saved preparation events" className="space-y-4">
        <h2 className="font-display text-lg font-bold text-[#efe8d6]">
          Your Saved Events &amp; Before / During / After Cards
        </h2>

        {loading ? (
          <p className="text-sm text-[#b9bfa9]">Loading your events...</p>
        ) : events.length === 0 ? (
          <div className="forest-glass p-5 text-xs text-[#b9bfa9]">
            No upcoming events created yet. Create one above to practice and save a persistent coping card.
          </div>
        ) : (
          <div className="space-y-4">
            {events.map((ev) => (
              <article key={ev.id} className="forest-glass p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[#efe8d6]">{ev.title}</h3>
                      <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[#1f2a22] border border-[rgba(239,232,214,0.2)] text-[#efe8d6]/85">
                        {EVENT_TYPE_LABELS[ev.event_type]}
                      </span>
                      {ev.event_datetime && (
                        <span className="text-[11px] text-[#8aa66b]">{ev.event_datetime}</span>
                      )}
                    </div>
                    <p className="text-xs text-[#b9bfa9] mt-0.5">
                      Goal: {ev.preparation_goal}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    {ev.turns_completed < ev.max_turns && ev.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={async () => {
                          setActiveEventId(ev.id);
                          setCurrentPrompt(
                            ev.turns[ev.turns.length - 1]?.scenario_prompt ||
                              'Picture the moment approaching cleanly. Practice your steady opening.'
                          );
                        }}
                        className="earthy-btn-secondary px-3 py-1 text-xs"
                      >
                        Resume Practice
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(ev.id)}
                      className="text-xs text-[#c78d62] hover:text-[#efe8d6] underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Persistent Before / During / After Coping Card */}
                {ev.coping_card && (
                  <div className="grid sm:grid-cols-3 gap-3 text-xs">
                    <div className="earthy-paper-card p-3.5 space-y-2">
                      <div className="font-bold uppercase text-[#7a3f20] text-[10px]">Before</div>
                      <div className="font-bold text-[#2b2a22]">
                        {ev.coping_card.before_activity_title || 'Quiet Personal Pause'}
                      </div>
                      <p className="text-[#4a483a]">{ev.coping_card.before_reason}</p>
                      {ev.coping_card.before_activity_id && (
                        <button
                          type="button"
                          onClick={() =>
                            handleStartBeforeActivity(ev.coping_card!.before_activity_id!)
                          }
                          className="earthy-btn-primary px-3 py-1 text-[11px]"
                        >
                          Start ({ev.coping_card.before_duration_minutes ?? 2}m) →
                        </button>
                      )}
                    </div>

                    <div className="rounded-[9px] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] p-3.5 space-y-1.5">
                      <div className="font-semibold uppercase text-[#8aa66b] text-[10px]">During</div>
                      <p className="text-[#efe8d6] leading-relaxed">
                        {ev.coping_card.during_reminder}
                      </p>
                    </div>

                    <div className="rounded-[9px] bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] p-3.5 space-y-1.5">
                      <div className="font-semibold uppercase text-[#8eb0c9] text-[10px]">After</div>
                      <p className="text-[#efe8d6] leading-relaxed">
                        {ev.coping_card.after_followup}
                      </p>
                    </div>
                  </div>
                )}

                {/* Post-event follow-up */}
                {ev.post_feedback ? (
                  <div className="rounded-[8px] bg-[#2a3a2f] border border-[#6b8f4e]/45 p-3 text-xs text-[#efe8d6]">
                    <strong>Post-event reflection saved:</strong> Rated{' '}
                    <span className="capitalize">{ev.post_feedback.useful_rating.replace('_', ' ')}</span>
                    {ev.post_feedback.change_next_time
                      ? ` • Next time: "${ev.post_feedback.change_next_time}"`
                      : ''}
                  </div>
                ) : (
                  <details className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3 text-xs">
                    <summary className="cursor-pointer font-semibold text-[#c78d62]">
                      After the event: record optional follow-up
                    </summary>
                    <div className="mt-3 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[#b9bfa9]">Did preparation feel useful?</span>
                        {(['yes', 'a_little', 'no'] as Rating[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setPostRatings((prev) => ({ ...prev, [ev.id]: r }))}
                            className={`px-2.5 py-0.5 rounded-[5px] border font-semibold capitalize ${
                              (postRatings[ev.id] || 'yes') === r
                                ? 'bg-[#964f29] text-[#efe8d6] border-[#b5653a]'
                                : 'bg-[#26352b] text-[#efe8d6] border-[rgba(239,232,214,0.16)]'
                            }`}
                          >
                            {r === 'a_little' ? 'A little' : r}
                          </button>
                        ))}
                      </div>

                      <input
                        type="text"
                        autoComplete="off"
                        maxLength={250}
                        value={postChanges[ev.id] || ''}
                        onChange={(e) =>
                          setPostChanges((prev) => ({ ...prev, [ev.id]: e.target.value }))
                        }
                        placeholder="What would you adjust next time? (optional)"
                        className="w-full px-3 py-1.5 rounded-[7px] bg-[#26352b] border border-[rgba(239,232,214,0.18)] text-[#efe8d6]"
                      />

                      <label className="flex items-center gap-2 text-[#efe8d6]">
                        <input
                          type="checkbox"
                          checked={Boolean(postUncomfortable[ev.id])}
                          onChange={(e) =>
                            setPostUncomfortable((prev) => ({
                              ...prev,
                              [ev.id]: e.target.checked,
                            }))
                          }
                        />
                        <span>The suggested strategy felt uncomfortable</span>
                      </label>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handlePostFeedback(ev)}
                        className="earthy-btn-primary px-4 py-1.5 text-xs"
                      >
                        Save Post-Event Follow-Up
                      </button>
                    </div>
                  </details>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
