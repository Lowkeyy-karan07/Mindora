'use client';

import React from 'react';

interface SafetyScreenProps {
  onBack: () => void;
}

export function SafetyScreen({ onBack }: SafetyScreenProps) {
  return (
    <div className="max-w-xl mx-auto my-auto dusk-card-deep rounded-3xl p-6 sm:p-8 text-center space-y-6 animate-dusk-in">
      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#f472b6]/30 to-[#fb923c]/30 border border-[#f472b6]/40 text-[#fbcfe8] mx-auto flex items-center justify-center shadow-lg">
        <svg className="w-8 h-8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10Z" />
        </svg>
      </div>

      <div className="space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold text-[#f5f3ff] tracking-tight">
          Your wellbeing and safety come first
        </h2>
        <p className="text-[#e9d5ff] text-sm sm:text-base leading-relaxed">
          It sounds like you might be going through a very difficult moment. Mindora is a self-care reflection tool and isn&apos;t equipped to provide crisis support or emergency help.
        </p>
      </div>

      <div className="rounded-2xl p-5 text-left space-y-4 bg-white/10 border border-white/20">
        <h3 className="font-semibold text-[#f5f3ff] text-base">
          Please consider reaching out to someone who can help right now:
        </h3>

        <ul className="space-y-3 text-sm text-[#f5f3ff]/90">
          <li className="flex items-start gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-[#f472b6]/25 border border-[#f472b6]/50 text-[#fbcfe8] flex items-center justify-center font-bold text-xs mt-0.5">
              1
            </span>
            <div>
              <strong className="text-[#f5f3ff] block">A Trusted Person</strong>
              <span className="text-[#c4b5fd]">Call or text a friend, family member, or someone you trust to be with you.</span>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-[#fb923c]/25 border border-[#fb923c]/50 text-[#fed7aa] flex items-center justify-center font-bold text-xs mt-0.5">
              2
            </span>
            <div>
              <strong className="text-[#f5f3ff] block">Local Crisis Helpline</strong>
              <span className="text-[#c4b5fd]">
                Reach free, confidential support: US/Canada dial{' '}
                <a href="tel:988" className="text-[#fbcfe8] font-bold underline">988</a>, UK dial{' '}
                <a href="tel:111" className="text-[#fbcfe8] font-bold underline">111</a> or{' '}
                <a href="tel:116123" className="text-[#fbcfe8] font-bold underline">116 123</a>, Australia dial{' '}
                <a href="tel:131114" className="text-[#fbcfe8] font-bold underline">13 11 14</a>, or find global support at{' '}
                <a
                  href="https://findahelpline.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#fbcfe8] font-bold underline"
                >
                  findahelpline.com
                </a>{' '}
                or{' '}
                <a
                  href="https://www.befrienders.org/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#fbcfe8] font-bold underline"
                >
                  befrienders.org
                </a>.
              </span>
            </div>
          </li>

          <li className="flex items-start gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-[#6366f1]/30 border border-[#818cf8]/50 text-[#e0e7ff] flex items-center justify-center font-bold text-xs mt-0.5">
              3
            </span>
            <div>
              <strong className="text-[#f5f3ff] block">Local Emergency Services</strong>
              <span className="text-[#c4b5fd]">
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
          className="px-6 py-3 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[#f5f3ff] font-semibold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6]"
        >
          ← Return to Check-in
        </button>
      </div>
    </div>
  );
}
