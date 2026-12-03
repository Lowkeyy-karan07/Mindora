'use client';

import React from 'react';

interface SafetyScreenProps {
  onBack: () => void;
}

export function SafetyScreen({ onBack }: SafetyScreenProps) {
  return (
    <div className="max-w-xl mx-auto my-4 sm:my-8 p-6 sm:p-8 forest-glass-strong border border-rose-300/35 shadow-2xl text-[#ecfdf5] mindora-page-enter">
      <div className="flex items-center gap-3.5 text-rose-200 mb-5">
        <div className="w-11 h-11 rounded-2xl bg-rose-400/20 border border-rose-300/35 flex items-center justify-center shrink-0">
          <svg
            className="w-5 h-5 text-rose-200"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
        </div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#ecfdf5]">
          Your wellbeing and safety come first
        </h2>
      </div>

      <div className="space-y-4 text-[#d5ede3] text-sm sm:text-base leading-relaxed">
        <p>
          It sounds like you might be going through an especially difficult or overwhelming moment.
          Mindora is designed only for small everyday stress breaks and cannot provide crisis or
          medical support.
        </p>

        <p className="font-semibold text-[#ecfdf5]">
          Please consider reaching out right now to someone who can help support you:
        </p>

        <div className="bg-[#071f19]/60 border border-white/15 rounded-[22px] p-4 sm:p-5 space-y-4 text-sm">
          <div className="flex items-start gap-3">
            <span className="text-xl" aria-hidden="true">🤝</span>
            <div>
              <div className="font-bold text-[#ecfdf5]">A Trusted Person</div>
              <div className="text-[#a7c4b8]">
                Call, text, or sit with a close friend, family member, mentor, or colleague who can
                be with you right now.
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="text-xl" aria-hidden="true">📞</span>
            <div>
              <div className="font-bold text-[#ecfdf5]">Local Crisis Helpline</div>
              <div className="text-[#a7c4b8]">
                Trained listeners are available 24/7, free and confidential:
                <ul className="mt-1.5 space-y-1 list-disc list-inside text-xs sm:text-sm text-[#ecfdf5]/90">
                  <li><strong>US &amp; Canada:</strong> Call or text <strong>988</strong></li>
                  <li><strong>United Kingdom:</strong> Call <strong>111</strong> (NHS) or <strong>116 123</strong> (Samaritans)</li>
                  <li><strong>Australia:</strong> Call <strong>13 11 14</strong> (Lifeline)</li>
                  <li>
                    <strong>International:</strong> Find your local helpline at{' '}
                    <a
                      href="https://findahelpline.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#6ee7b7] hover:text-[#a3e635] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded"
                    >
                      findahelpline.com
                    </a>{' '}
                    or{' '}
                    <a
                      href="https://www.befrienders.org"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#6ee7b7] hover:text-[#a3e635] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded"
                    >
                      befrienders.org
                    </a>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="text-xl" aria-hidden="true">🚑</span>
            <div>
              <div className="font-bold text-[#ecfdf5]">Local Emergency Services</div>
              <div className="text-[#a7c4b8]">
                If you feel in immediate danger of hurting yourself or someone else, please dial your
                local emergency number (e.g. 911, 999, 112) or go to the nearest emergency room.
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={onBack}
          className="px-5 py-2.5 text-sm font-semibold text-[#ecfdf5] bg-white/10 hover:bg-white/20 border border-white/20 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
        >
          Return to Check-in
        </button>
      </div>
    </div>
  );
}
