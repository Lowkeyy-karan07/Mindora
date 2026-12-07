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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[rgba(239,232,214,0.16)]">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#efe8d6]">
            Thought Clarity
          </h1>
          <p className="text-sm text-[#b9bfa9]">
            Untangle heavy thoughts gently—separating what happened from what feels uncertain.
          </p>
        </div>

        <Link
          href="/"
          className="earthy-btn-secondary px-4 py-2 text-xs self-start"
        >
          ← Back to Check-in
        </Link>
      </div>

      {/* Mode Selector: Thought Clarity vs Just Listen */}
      <div className="forest-glass p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[#b9bfa9]">
            Choose how Mindora responds
          </span>
          <span className="text-xs text-[#b9bfa9]">
            Turn {turnCount} of {MAX_TURNS} max
          </span>
        </div>

        <div className="grid sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Reflection mode">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'thought_clarity'}
            onClick={() => setMode('thought_clarity')}
            className={`p-3.5 rounded-[8px] text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${
              mode === 'thought_clarity'
                ? 'bg-[#26352b] border-2 border-[#b5653a] text-[#efe8d6]'
                : 'bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] text-[#b9bfa9] hover:text-[#efe8d6]'
            }`}
          >
            <div className="font-display font-bold text-sm text-[#efe8d6]">Thought Clarity</div>
            <div className="text-xs mt-0.5">
              Organizes observation, interpretation, uncertainties, and optional next step.
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={mode === 'just_listen'}
            onClick={() => setMode('just_listen')}
            className={`p-3.5 rounded-[8px] text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${
              mode === 'just_listen'
                ? 'bg-[#26352b] border-2 border-[#b5653a] text-[#efe8d6]'
                : 'bg-[#1f2a22] border border-[rgba(239,232,214,0.16)] text-[#b9bfa9] hover:text-[#efe8d6]'
            }`}
          >
            <div className="font-display font-bold text-sm text-[#efe8d6]">Just Listen</div>
            <div className="text-xs mt-0.5">
              Reflective listening without questions, probing, or unsolicited advice.
            </div>
          </button>
        </div>

        {mode === 'thought_clarity' && (
          <label className="flex items-center gap-2 text-xs text-[#efe8d6]/90 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={includeNextStep}
              onChange={(e) => setIncludeNextStep(e.target.checked)}
              className="rounded border-[rgba(239,232,214,0.3)]"
            />
            <span>Include one optional small next step (uncheck to decline advice)</span>
          </label>
        )}
      </div>

      {/* Input Form (bounded up to 3 turns to avoid rumination loops) */}
      <form onSubmit={handleAnalyze} autoComplete="off" className="earthy-paper-card p-5 space-y-4">
        <label htmlFor="clarity-thought-input" className="block font-display text-base font-bold text-[#2b2a22]">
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
          className="earthy-paper-input w-full px-4 py-3 text-sm placeholder:font-display placeholder:italic"
        />

        {error && (
          <div role="alert" className="p-3 rounded-[8px] bg-[#7b3121] border border-[#b5653a]/60 text-xs text-[#efe8d6]">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleStopAndReset}
            className="px-4 py-2 rounded-[7px] border border-[#b5653a]/60 bg-[#3b211b] hover:bg-[#4e2a22] text-[#efe8d6] text-xs font-semibold"
          >
            Stop &amp; Clear
          </button>

          <button
            type="submit"
            disabled={!thought.trim() || loading || turnCount >= MAX_TURNS}
            className="earthy-btn-primary px-6 py-2.5 text-sm disabled:opacity-45"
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
            <span className="text-xs font-semibold uppercase tracking-wider text-[#b9bfa9]">
              {result.mode === 'just_listen' ? 'Listening alongside you' : 'Structured clarity breakdown'}
            </span>
            <span className="text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full border border-[rgba(239,232,214,0.24)] bg-[#1f2a22] text-[#efe8d6]">
              {result.by === 'ai' ? 'AI' : 'Manual / Rules'}
            </span>
          </div>

          {result.possible_harm_note && (
            <div role="note" className="rounded-[8px] bg-[#2f2b1f] border border-[#c9a227]/50 p-3.5 text-xs text-[#efe8d6] leading-relaxed">
              <strong className="block text-[#d9b43a] mb-0.5">Important support note:</strong>
              {result.possible_harm_note}
            </div>
          )}

          {result.bounded_note && (
            <div className="rounded-[8px] bg-[#2a3a2f] border border-[#6b8f4e]/45 p-3 text-xs text-[#efe8d6]/90">
              {result.bounded_note}
            </div>
          )}

          <div className="space-y-3 text-sm">
            <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3.5">
              <div className="text-xs font-semibold text-[#c78d62] mb-1">
                1. What you reported happened
              </div>
              <p className="text-[#efe8d6]">{result.observation}</p>
            </div>

            <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3.5">
              <div className="text-xs font-semibold text-[#c78d62] mb-1">
                2. {result.mode === 'just_listen' ? 'What this is carrying' : 'What your mind is interpreting right now'}
              </div>
              <p className="text-[#efe8d6]">{result.interpretation}</p>
            </div>

            <div className="rounded-[8px] bg-[#1f2a22] border border-[rgba(239,232,214,0.14)] p-3.5">
              <div className="text-xs font-semibold text-[#c78d62] mb-1">
                3. What remains uncertain
              </div>
              <ul className="list-disc pl-5 space-y-1 text-[#efe8d6]/90 text-xs sm:text-sm">
                {result.uncertainties.map((u, idx) => (
                  <li key={idx}>{u}</li>
                ))}
              </ul>
            </div>

            {result.mode === 'thought_clarity' && result.gentle_question && !skipQuestion && (
              <div className="earthy-paper-card p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#7a3f20]">
                    4. Optional reflection question
                  </span>
                  <button
                    type="button"
                    onClick={() => setSkipQuestion(true)}
                    className="text-xs text-[#6e6b58] hover:text-[#2b2a22] underline"
                  >
                    Skip question
                  </button>
                </div>
                <p className="text-[#2b2a22] font-medium text-sm">{result.gentle_question}</p>
                <textarea
                  autoComplete="off"
                  rows={2}
                  value={userReflectionNote}
                  onChange={(e) => setUserReflectionNote(e.target.value)}
                  placeholder="Optional personal note (leave blank if you prefer)..."
                  className="earthy-paper-input w-full px-3 py-2 text-xs"
                />
              </div>
            )}

            {result.mode === 'thought_clarity' && result.next_step && (
              <div className="rounded-[8px] bg-[#2a3a2f] border border-[#6b8f4e]/50 p-3.5">
                <div className="text-xs font-semibold text-[#8aa66b] mb-1">
                  5. One manageable next step (optional)
                </div>
                <p className="text-[#efe8d6] text-sm">{result.next_step}</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[rgba(239,232,214,0.16)]">
            <button
              type="button"
              onClick={handleStopAndReset}
              className="text-xs text-[#b9bfa9] hover:text-[#efe8d6] underline"
            >
              Finish without saving
            </button>

            <button
              type="button"
              disabled={savingToPlaybook}
              onClick={handleSaveAndRateFeedback}
              className="earthy-btn-primary px-5 py-2.5 text-xs sm:text-sm disabled:opacity-50"
            >
              {savingToPlaybook ? 'Saving...' : 'Save reflection & rate helpfulness →'}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
