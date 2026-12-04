'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ParkedThought, ParkedThoughtStatus } from '@/types';

const STATUS_STYLES: Record<ParkedThoughtStatus, { label: string; cls: string }> = {
  parked: {
    label: 'Parked',
    cls: 'bg-[#6ee7b7]/15 text-[#6ee7b7] border-[#6ee7b7]/35',
  },
  revisited: {
    label: 'Revisited',
    cls: 'bg-sky-400/15 text-sky-200 border-sky-300/35',
  },
  deferred: {
    label: 'Deferred',
    cls: 'bg-amber-400/15 text-amber-200 border-amber-300/35',
  },
  resolved: {
    label: 'Resolved',
    cls: 'bg-[#a3e635]/20 text-[#a3e635] border-[#a3e635]/40',
  },
};

export default function MorningBriefPage() {
  const [items, setItems] = useState<ParkedThought[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadItems() {
      try {
        const res = await fetch('/api/morning-brief');
        if (!res.ok) throw new Error('Could not load morning brief');
        const data = await res.json();
        if (!cancelled) setItems(data.items || []);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Load failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadItems();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateStatus = async (id: string, status: ParkedThoughtStatus) => {
    try {
      setBusyId(id);
      const res = await fetch('/api/morning-brief', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error('Update failed');
      const data = await res.json();
      setItems((prev) => prev.map((it) => (it.id === id ? data.item : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      setBusyId(id);
      const res = await fetch(`/api/morning-brief?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Delete failed');
      setItems((prev) => prev.filter((it) => it.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 pb-10 mindora-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/15">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#ecfdf5]">
            Morning Brief
          </h1>
          <p className="text-sm text-[#a7c4b8]">
            Parked concerns from Night Mode—stays open until you choose how to resolve or handle each item.
          </p>
        </div>

        <div className="flex gap-2">
          <Link
            href="/night-mode"
            className="px-4 py-2 rounded-full border border-white/20 bg-white/10 text-xs font-bold text-[#ecfdf5]"
          >
            Night Mode
          </Link>
          <Link
            href="/"
            className="px-4 py-2 rounded-full bg-[#a3e635] text-[#0b2a22] text-xs font-extrabold"
          >
            + Check In
          </Link>
        </div>
      </div>

      <p className="text-xs text-[#a7c4b8] forest-glass p-3.5 border border-white/10">
        Thought Parking supports calm nighttime offloading, not clinical insomnia treatment. Mindora never automatically marks your concerns as resolved.
      </p>

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-500/20 border border-rose-300/40 text-xs text-rose-100">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-6 text-center text-sm text-[#a7c4b8]">Loading parked thoughts...</div>
      ) : items.length === 0 ? (
        <div className="forest-glass p-6 text-center space-y-2 text-sm text-[#a7c4b8]">
          <p className="font-bold text-[#ecfdf5]">No parked concerns right now</p>
          <p className="text-xs">
            When you park nonurgent thoughts in Night Mode, your approved summary and next steps appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => {
            const st = STATUS_STYLES[item.status] || STATUS_STYLES.parked;
            const busy = busyId === item.id;
            return (
              <article
                key={item.id}
                className="forest-glass p-5 space-y-3 border border-white/15"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full border ${st.cls}`}>
                    {st.label}
                  </span>
                  <span className="text-[11px] text-[#a7c4b8]">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>

                <h2 className="text-base font-extrabold text-[#ecfdf5]">
                  {item.approved_summary}
                </h2>

                {item.raw_concern !== item.approved_summary && (
                  <p className="text-xs text-[#a7c4b8]">
                    <strong>Original note:</strong> {item.raw_concern}
                  </p>
                )}

                {item.saved_context && (
                  <p className="text-xs text-[#d5ede3]">
                    <strong>Saved context:</strong> {item.saved_context}
                  </p>
                )}

                {item.next_step && (
                  <div className="rounded-xl bg-[#071f19]/55 border border-[#6ee7b7]/25 p-3 text-xs text-[#d5ede3]">
                    <strong className="text-[#6ee7b7]">Optional morning step:</strong> {item.next_step}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateStatus(item.id, 'revisited')}
                    className="px-3 py-1 rounded-full bg-sky-400/15 hover:bg-sky-400/25 border border-sky-300/35 text-sky-100 font-semibold"
                  >
                    Revisit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateStatus(item.id, 'deferred')}
                    className="px-3 py-1 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-300/35 text-amber-100 font-semibold"
                  >
                    Defer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateStatus(item.id, 'resolved')}
                    className="px-3 py-1 rounded-full bg-[#a3e635]/20 hover:bg-[#a3e635]/35 border border-[#a3e635]/40 text-[#a3e635] font-bold"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelete(item.id)}
                    className="px-3 py-1 rounded-full bg-rose-500/15 hover:bg-rose-500/30 border border-rose-300/35 text-rose-100 font-semibold ml-auto"
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
