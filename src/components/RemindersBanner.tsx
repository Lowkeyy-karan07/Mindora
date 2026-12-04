'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RemindersPayload } from '@/types';

const NOTIFIED_IDS_KEY = 'mindora_notified_reminder_ids';

export function RemindersBanner() {
  const [payload, setPayload] = useState<RemindersPayload | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/reminders');
        if (!res.ok) return;
        const data = (await res.json()) as RemindersPayload;
        if (cancelled) return;
        setPayload(data);

        // Optional non-sensitive browser notification ONLY while app is open & explicitly granted
        if (
          data.preferences?.reminders_enabled &&
          data.preferences?.browser_notifications_enabled &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          const dueList = data.reminders.filter((r) => r.is_due);
          if (dueList.length > 0) {
            try {
              const seenRaw = sessionStorage.getItem(NOTIFIED_IDS_KEY);
              const seen = seenRaw ? (JSON.parse(seenRaw) as string[]) : [];
              const unseen = dueList.find((r) => !seen.includes(r.id));
              if (unseen) {
                new Notification('Mindora', {
                  body: 'You have a gentle reminder waiting when you have a moment.',
                });
                sessionStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify([...seen, unseen.id]));
              }
            } catch {
              // ignore storage/notification edge errors
            }
          }
        }
      } catch {
        // non-blocking banner
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!payload || !payload.preferences.reminders_enabled || payload.reminders.length === 0) {
    return null;
  }

  const handleAction = async (
    action: 'dismiss' | 'postpone',
    reminderId: string,
    minutes: number = 30
  ) => {
    try {
      setBusyId(reminderId);
      const res = await fetch('/api/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          action === 'postpone'
            ? { action: 'postpone', reminderId, minutes }
            : { action: 'dismiss', reminderId }
        ),
      });
      if (res.ok) {
        setPayload((await res.json()) as RemindersPayload);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (reminderId: string) => {
    try {
      setBusyId(reminderId);
      const res = await fetch(`/api/reminders?id=${encodeURIComponent(reminderId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = (await res.json()) as RemindersPayload;
        setPayload(data);
      }
    } finally {
      setBusyId(null);
    }
  };

  const visibleReminders = payload.reminders.slice(0, 3);

  return (
    <section
      aria-label="In-app reminders"
      className="forest-glass p-4 sm:p-5 space-y-2.5 border border-[#6ee7b7]/30"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#6ee7b7]">
          <span aria-hidden="true">🔔</span>
          <span>
            Gentle Reminders ({payload.due_count > 0 ? `${payload.due_count} due` : `${payload.reminders.length} scheduled`})
          </span>
        </div>
        <Link
          href="/playbook#reminders"
          className="text-[11px] font-semibold text-[#a7c4b8] hover:text-[#a3e635] underline"
        >
          Configure reminders
        </Link>
      </div>

      <div className="space-y-2">
        {visibleReminders.map((rem) => (
          <div
            key={rem.id}
            className="rounded-2xl bg-[#071f19]/55 border border-white/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <div className="space-y-0.5">
              <div className="font-semibold text-[#ecfdf5] flex items-center gap-1.5">
                {rem.is_due && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#a3e635]/20 text-[#a3e635] text-[10px] font-bold">
                    Due
                  </span>
                )}
                <span>{rem.title}</span>
              </div>
              <div className="text-[11px] text-[#a7c4b8]">
                Scheduled: {new Date(rem.due_at).toLocaleString()}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={rem.action_href}
                className="px-2.5 py-1 rounded-full bg-[#a3e635] text-[#0b2a22] font-bold text-[11px]"
              >
                Open
              </Link>
              <button
                type="button"
                disabled={busyId === rem.id}
                onClick={() => handleAction('postpone', rem.id, 30)}
                className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[#ecfdf5] text-[11px] font-semibold"
              >
                +30m
              </button>
              <button
                type="button"
                disabled={busyId === rem.id}
                onClick={() => handleAction('dismiss', rem.id)}
                className="px-2.5 py-1 rounded-full bg-white/5 hover:bg-white/15 text-[#a7c4b8] text-[11px]"
              >
                Dismiss
              </button>
              <button
                type="button"
                disabled={busyId === rem.id}
                onClick={() => handleDelete(rem.id)}
                aria-label={`Delete reminder ${rem.title}`}
                className="px-2 py-1 rounded-full bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 text-[11px]"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
