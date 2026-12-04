'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SafetyScreen } from '@/components/SafetyScreen';
import { ThoughtClarityMode, ThoughtClarityResult } from '@/types';

const MAX_TURNS = 3;

export default function ThoughtClarityPage() {
  const router = useRouter();
  const [mode, setMode] = useState<ThoughtClarityMode>('thought_clarity');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'just_listen') {
      const id = setTimeout(() => setMode('just_listen'), 0);
      return () => clearTimeout(id);
    }
    return undefined;
  }, []);
  const [thought, setThought] = useState('');
  const [includeNextStep, setIncludeNextStep] = useState(true);
  const [skipQuestion, setSkipQuestion] = useState(false);
  const [userReflectionNote, setUserReflectionNote] = useState('');
  const [turnCount, setTurnCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [savingToPlaybook, setSavingToPlaybook] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [safetyTriggered, setSafetyTriggered] = useState(false);
  const [result, setResult] = useState<ThoughtClarityResult | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thought.trim() || loading || turnCount >= MAX_TURNS) return;

    const nextTurn = turnCount + 1;
    try {
      setLoading(true);
      setError(null);
      setSkipQuestion(false);

      const res = await fetch('/api/thought-clarity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          thought: thought.trim(),
          mode,
          includeNextStep: mode === 'thought_clarity' ? includeNextStep : false,
          turnCount: nextTurn,
        }),
      });
      if (!res.ok) throw new Error('Could not process reflection right now');
      const data = (await res.json()) as ThoughtClarityResult;

      if (data.safety) {
        setSafetyTriggered(true);
        setResult(null);
        return;
      }

      setResult(data);
      setTurnCount(nextTurn);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAndRateFeedback = async () => {
    if (!result) return;
    try {
      setSavingToPlaybook(true);
      // Create a genuine session on existing 'separate-facts-feelings' journaling activity, save journal, mark complete,
      // and transition directly to the existing Feedback screen connected to Personal Coping Playbook.
      const sessRes = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activityId: 'separate-facts-feelings' }),
      });
      if (!sessRes.ok) throw new Error('Could not save session');
      const sessData = await sessRes.json();
      const sessionId = sessData.session?.id;
      if (!sessionId) throw new Error('Missing session identifier');

      const summaryText = [
        `Mode: ${result.mode}`,
        `Observed: ${result.observation}`,
        `Interpretation: ${result.interpretation}`,
        userReflectionNote.trim() ? `Reflection: ${userReflectionNote.trim()}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      await fetch('/api/journal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          prompt: result.gentle_question || 'Thought Clarity reflection',
          text: summaryText.slice(0, 2000),
        }),
      });

      await fetch('/api/session/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });

      router.push(`/activity/${sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reflection');
      setSavingToPlaybook(false);
    }
  };

  const handleStopAndReset = () => {
    setResult(null);
    setThought('');
    setUserReflectionNote('');
    setTurnCount(0);
    setSkipQuestion(false);
    setError(null);
  };

  if (safetyTriggered) {
    return (
      <SafetyScreen
        onBack={() => {
          setSafetyTriggered(false);
          handleStopAndReset();
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-10 mindora-page-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/15">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ecfdf5]">
            Thought Clarity
          </h1>
          <p className="text-sm text-[#a7c4b8]">
            Untangle heavy thoughts gently—separating what happened from what feels uncertain.
          </p>
        </div>

        <Link
          href="/"
          className="px-4 py-2 rounded-full border border-white/20 bg-white/10 hover:bg-white/20 text-xs font-bold text-[#ecfdf5] self-start"
        >
          ← Back to Check-in
        </Link>
      </div>

      {/* Mode Selector: Thought Clarity vs Just Listen */}
      <div className="forest-glass p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6ee7b7]">
            Choose how Mindora responds
          </span>
          <span className="text-xs text-[#a7c4b8]">
            Turn {turnCount} of {MAX_TURNS} max
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Reflection mode">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'thought_clarity'}
            onClick={() => setMode('thought_clarity')}
            className={`p-3.5 rounded-2xl border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] ${
              mode === 'thought_clarity'
                ? 'bg-[#6ee7b7]/20 border-[#6ee7b7] text-[#ecfdf5]'
                : 'bg-white/5 border-white/15 text-[#a7c4b8] hover:text-[#ecfdf5]'
            }`}
          >
            <div className="font-extrabold text-sm text-[#ecfdf5]">Thought Clarity</div>
            <div className="text-xs mt-0.5">
              Organizes observation, interpretation, uncertainties, and optional next step.
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={mode === 'just_listen'}
            onClick={() => setMode('just_listen')}
            className={`p-3.5 rounded-2xl border text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] ${
              mode === 'just_listen'
                ? 'bg-[#6ee7b7]/20 border-[#6ee7b7] text-[#ecfdf5]'
                : 'bg-white/5 border-white/15 text-[#a7c4b8] hover:text-[#ecfdf5]'
            }`}
          >
            <div className="font-extrabold text-sm text-[#ecfdf5]">Just Listen</div>
            <div className="text-xs mt-0.5">
              Reflective listening without questions, probing, or unsolicited advice.
            </div>
          </button>
        </div>

        {mode === 'thought_clarity' && (
          <label className="flex items-center gap-2 text-xs text-[#d5ede3] pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={includeNextStep}
              onChange={(e) => setIncludeNextStep(e.target.checked)}
              className="rounded border-white/30"
            />
            <span>Include one optional small next step (uncheck to decline advice)</span>
          </label>
        )}
      </div>

      {/* Input Form (bounded up to 3 turns to avoid rumination loops) */}
      <form onSubmit={handleAnalyze} autoComplete="off" className="forest-glass p-5 space-y-4">
        <label htmlFor="clarity-thought-input" className="block text-sm font-bold text-[#ecfdf5]">
          What thought or worry feels heavy right now?
        </label>
        <textarea
          id="clarity-thought-input"
          name="clarity-thought"
          autoComplete="off"
          rows={4}
          maxLength={1200}
          disabled={turnCount >= MAX_TURNS || loading}
          value={thought}
          onChange={(e) => setThought(e.target.value)}
          placeholder="e.g., My friend hasn't replied. Everyone probably dislikes me."
          className="w-full px-4 py-3 rounded-2xl border border-white/15 bg-[#071f19]/60 text-sm text-[#ecfdf5] placeholder:text-[#a7c4b8]/70 focus:outline-none focus:ring-2 focus:ring-[#a3e635]"
        />

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-rose-500/20 border border-rose-300/40 text-xs text-rose-100">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleStopAndReset}
            className="px-4 py-2 rounded-full border border-rose-300/35 bg-rose-500/15 hover:bg-rose-500/30 text-rose-100 text-xs font-bold"
          >
            Stop &amp; Clear
          </button>

          <button
            type="submit"
            disabled={!thought.trim() || loading || turnCount >= MAX_TURNS}
            className="px-6 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] font-extrabold text-sm disabled:opacity-45 transition-colors"
          >
            {loading
              ? 'Organizing gently...'
              : turnCount >= MAX_TURNS
              ? 'Session limit reached (pause gently)'
              : mode === 'just_listen'
              ? 'Share & Just Listen →'
              : 'Organize Thought →'}
          </button>
        </div>
      </form>

      {/* Structured Result */}
      {result && (
        <section aria-label="Reflection output" className="forest-glass-strong p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#6ee7b7]">
              {result.mode === 'just_listen' ? 'Listening alongside you' : 'Structured clarity breakdown'}
            </span>
            <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full border border-white/20 bg-white/10 text-[#ecfdf5]">
              {result.by === 'ai' ? 'AI' : 'Manual / Rules'}
            </span>
          </div>

          {result.possible_harm_note && (
            <div role="note" className="rounded-2xl bg-amber-400/15 border border-amber-300/40 p-3.5 text-xs text-amber-100 leading-relaxed">
              <strong className="block text-[#fef3c7] mb-0.5">Important support note:</strong>
              {result.possible_harm_note}
            </div>
          )}

          {result.bounded_note && (
            <div className="rounded-2xl bg-[#6ee7b7]/15 border border-[#6ee7b7]/35 p-3 text-xs text-[#d5ede3]">
              {result.bounded_note}
            </div>
          )}

          <div className="space-y-3 text-sm">
            <div className="rounded-2xl bg-[#071f19]/55 border border-white/12 p-3.5">
              <div className="text-xs font-bold text-[#6ee7b7] mb-1">
                1. What you reported happened
              </div>
              <p className="text-[#ecfdf5]">{result.observation}</p>
            </div>

            <div className="rounded-2xl bg-[#071f19]/55 border border-white/12 p-3.5">
              <div className="text-xs font-bold text-[#6ee7b7] mb-1">
                2. {result.mode === 'just_listen' ? 'What this is carrying' : 'What your mind is interpreting right now'}
              </div>
              <p className="text-[#ecfdf5]">{result.interpretation}</p>
            </div>

            <div className="rounded-2xl bg-[#071f19]/55 border border-white/12 p-3.5">
              <div className="text-xs font-bold text-[#6ee7b7] mb-1">
                3. What remains uncertain
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[#d5ede3] text-xs sm:text-sm">
                {result.uncertainties.map((u, idx) => (
                  <li key={idx}>{u}</li>
                ))}
              </ul>
            </div>

            {result.mode === 'thought_clarity' && result.gentle_question && !skipQuestion && (
              <div className="rounded-2xl bg-[#071f19]/65 border border-[#6ee7b7]/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#6ee7b7]">
                    4. Optional reflection question
                  </span>
                  <button
                    type="button"
                    onClick={() => setSkipQuestion(true)}
                    className="text-xs text-[#a7c4b8] hover:text-[#ecfdf5] underline"
                  >
                    Skip question
                  </button>
                </div>
                <p className="text-[#ecfdf5] text-sm">{result.gentle_question}</p>
                <textarea
                  autoComplete="off"
                  rows={2}
                  value={userReflectionNote}
                  onChange={(e) => setUserReflectionNote(e.target.value)}
                  placeholder="Optional personal note (leave blank if you prefer)..."
                  className="w-full px-3 py-2 rounded-xl bg-[#0b2a22] border border-white/15 text-xs text-[#ecfdf5]"
                />
              </div>
            )}

            {result.mode === 'thought_clarity' && result.next_step && (
              <div className="rounded-2xl bg-[#a3e635]/10 border border-[#a3e635]/35 p-3.5">
                <div className="text-xs font-bold text-[#a3e635] mb-1">
                  5. One manageable next step (optional)
                </div>
                <p className="text-[#ecfdf5] text-sm">{result.next_step}</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/15">
            <button
              type="button"
              onClick={handleStopAndReset}
              className="text-xs text-[#a7c4b8] hover:text-[#ecfdf5] underline"
            >
              Finish without saving
            </button>

            <button
              type="button"
              disabled={savingToPlaybook}
              onClick={handleSaveAndRateFeedback}
              className="px-5 py-2.5 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-[#0b2a22] text-xs sm:text-sm font-extrabold disabled:opacity-50"
            >
              {savingToPlaybook ? 'Saving...' : 'Save reflection & rate helpfulness →'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
