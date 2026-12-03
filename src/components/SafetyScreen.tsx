'use client';

import React from 'react';

interface SafetyScreenProps {
  onBack: () => void;
}

export function SafetyScreen({ onBack }: SafetyScreenProps) {
  return (
    <div className="max-w-xl mx-auto my-auto night-card rounded-3xl p-6 sm:p-8 text-center space-y-6 animate-night-in">
      <div className="w-14 h-14 rounded-full bg-[#1a2347] border border-[#fde68a]/40 text-[#fde68a] mx-auto flex items-center justify-center shadow-[0_0_24px_-6px_rgba(253,230,138,0.45)]">
        <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10Z" />
        </svg>
      </div>

      <div className="space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold text-[#e8ecff] tracking-tight">
          Your wellbeing and safety come first
        </h2>
        <p className="text-[#9aa6d1] text-sm sm:text-base leading-relaxed">
          It sounds like you might be going through a very difficult moment. Mindora is a self-care reflection tool and isn&apos;t equipped to provide crisis support or emergency help.
        </p>
      </div>

      <div className="rounded-2xl p-5 text-left space-y-4 bg-[#0b1020]/70 border border-[#2a3560]">
        <h3 className="font-semibold text-[#e8ecff] text-base">
          Please consider reaching out to someone who can help right now:
        </h3>

        <ul className="space-y-3.5 text-sm text-[#e8ecff]">
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-[#7aa2ff]/20 border border-[#7aa2ff]/50 text-[#7aa2ff] flex items-center justify-center font-bold text-xs mt-0.5">
              1
            </span>
            <div>
              <strong className="text-[#e8ecff] block">A Trusted Person</strong>
              <span className="text-[#9aa6d1]">Call or text a friend, family member, or someone you trust to be with you.</span>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-[#fde68a]/20 border border-[#fde68a]/40 text-[#fde68a] flex items-center justify-center font-bold text-xs mt-0.5">
              2
            </span>
            <div>
              <strong className="text-[#e8ecff] block">Local Crisis Helpline</strong>
              <span className="text-[#9aa6d1]">
                Reach free, confidential support: US/Canada dial{' '}
                <a href="tel:988" className="text-[#fde68a] font-semibold underline">988</a>, UK dial{' '}
                <a href="tel:111" className="text-[#fde68a] font-semibold underline">111</a> or{' '}
                <a href="tel:116123" className="text-[#fde68a] font-semibold underline">116 123</a>, Australia dial{' '}
                <a href="tel:131114" className="text-[#fde68a] font-semibold underline">13 11 14</a>, or find global support at{' '}
                <a
                  href="https://findahelpline.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#7aa2ff] font-semibold underline"
                >
                  findahelpline.com
                </a>{' '}
                or{' '}
                <a
                  href="https://www.befrienders.org/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#7aa2ff] font-semibold underline"
                >
                  befrienders.org
                </a>.
              </span>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span className="shrink-0 w-6 h-6 rounded-full bg-[#7aa2ff]/20 border border-[#7aa2ff]/50 text-[#7aa2ff] flex items-center justify-center font-bold text-xs mt-0.5">
              3
            </span>
            <div>
              <strong className="text-[#e8ecff] block">Local Emergency Services</strong>
              <span className="text-[#9aa6d1]">
                If you are in immediate physical danger, please call your local emergency number (e.g., 911, 999, 112) or visit the nearest emergency center.
              </span>
            </div>
          </li>
        </ul>
      </div>

      <div className="pt-2">
        <button
          type="button"
          onClick={onBack}
          className="px-6 py-3 rounded-full bg-[#1a2347] hover:bg-[#232f5c] border border-[#2a3560] text-[#e8ecff] font-semibold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff]"
        >
          ← Return to Check-in
        </button>
      </div>
    </div>
  );
}
