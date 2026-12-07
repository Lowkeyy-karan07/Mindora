'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ParkedThought, ParkedThoughtStatus } from '@/types';

const STATUS_STYLES: Record<ParkedThoughtStatus, { label: string; cls: string }> = {
  parked: {
    label: 'Parked',
    cls: 'bg-[#2a3a2f] text-[#8aa66b] border-[#6b8f4e]/45',
  },
  revisited: {
    label: 'Revisited',
    cls: 'bg-[#222d35] text-[#8eb0c9] border-[#6f8aa0]/45',
  },
  deferred: {
    label: 'Deferred',
    cls: 'bg-[#2f2b1f] text-[#d9b43a] border-[#c9a227]/45',
  },
  resolved: {
    label: 'Resolved',
    cls: 'bg-[#263529] text-[#a7ab8f] border-[#8aa66b]/45',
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[rgba(239,232,214,0.16)]">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#efe8d6]">
            Morning Brief
          </h1>
          <p className="text-sm text-[#b9bfa9]">
            Parked concerns from Night Mode—stays open until you choose how to resolve or handle each item.
          </p>
        </div>

        <div className="flex gap-2">
          <Link
            href="/night-mode"
            className="earthy-btn-secondary px-4 py-2 text-xs"
          >
            Night Mode
          </Link>
          <Link
            href="/"
            className="earthy-btn-primary px-4 py-2 text-xs"
          >
            + Check In
          </Link>
        </div>
      </div>

      <p className="text-xs text-[#b9bfa9] forest-glass p-3.5">
        Thought Parking supports calm nighttime offloading, not clinical insomnia treatment. Mindora never automatically marks your concerns as resolved.
      </p>

      {error && (
        <div role="alert" className="p-3 rounded-[8px] bg-[#3b211b] border border-[#b5653a]/50 text-xs text-[#efe8d6]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-6 text-center text-sm text-[#b9bfa9]">Loading parked thoughts...</div>
      ) : items.length === 0 ? (
        <div className="forest-glass p-6 text-center space-y-2 text-sm text-[#b9bfa9]">
          <p className="font-display font-bold text-[#efe8d6]">No parked concerns right now</p>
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
                className="forest-glass p-5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[10px] font-semibold uppercase px-2.5 py-0.5 rounded-full border ${st.cls}`}>
                    {st.label}
                  </span>
                  <span className="text-[11px] text-[#b9bfa9]">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>

                <h2 className="font-display text-base font-bold text-[#efe8d6]">
                  {item.approved_summary}
                </h2>

                {item.raw_concern !== item.approved_summary && (
                  <p className="text-xs text-[#b9bfa9]">
                    <strong>Original note:</strong> {item.raw_concern}
                  </p>
                )}

                {item.saved_context && (
                  <p className="text-xs text-[#efe8d6]/85">
                    <strong>Saved context:</strong> {item.saved_context}
                  </p>
                )}

                {item.next_step && (
                  <div className="earthy-paper-card p-3 text-xs text-[#2b2a22]">
                    <strong className="text-[#4a6235]">Optional morning step:</strong> {item.next_step}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateStatus(item.id, 'revisited')}
                    className="px-3 py-1 rounded-[6px] bg-[#222d35] hover:bg-[#2a3842] border border-[#6f8aa0]/45 text-[#8eb0c9] font-semibold"
                  >
                    Revisit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateStatus(item.id, 'deferred')}
                    className="px-3 py-1 rounded-[6px] bg-[#2f2b1f] hover:bg-[#3a3525] border border-[#c9a227]/45 text-[#d9b43a] font-semibold"
                  >
                    Defer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateStatus(item.id, 'resolved')}
                    className="px-3 py-1 rounded-[6px] bg-[#2a3a2f] hover:bg-[#334639] border border-[#6b8f4e]/55 text-[#8aa66b] font-semibold"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelete(item.id)}
                    className="px-3 py-1 rounded-[6px] bg-[#3b211b] hover:bg-[#4e2a22] border border-[#b5653a]/45 text-[#efe8d6] font-semibold ml-auto"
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
