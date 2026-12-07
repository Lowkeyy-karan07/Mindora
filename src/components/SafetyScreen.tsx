'use client';

import React from 'react';
import { PineBranchMark } from './BotanicalMarks';

interface SafetyScreenProps {
  onBack: () => void;
}

export function SafetyScreen({ onBack }: SafetyScreenProps) {
  return (
    <div className="max-w-xl mx-auto my-4 sm:my-8 p-6 sm:p-8 bg-[#26352b] border-2 border-[#b5653a]/65 rounded-[10px] text-[#efe8d6] mindora-page-enter">
      <div className="flex items-start justify-between gap-3 mb-5 pb-3 border-b border-[rgba(239,232,214,0.14)]">
        <div className="space-y-1">
          <span className="text-xs font-bold uppercase tracking-wider text-[#d98457]">
            Care &amp; safety check
          </span>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#efe8d6]">
            Your wellbeing and safety come first
          </h2>
        </div>
        <PineBranchMark className="w-8 h-8 text-[#8aa66b] shrink-0" />
      </div>

      <div className="space-y-4 text-[#efe8d6] text-base leading-relaxed">
        <p>
          It sounds like you might be going through an especially difficult or overwhelming moment.
          Mindora is designed only for small everyday stress breaks and cannot provide crisis or
          medical support.
        </p>

        <p className="font-semibold text-[#efe8d6]">
          Please consider reaching out right now to someone who can help support you:
        </p>

        <div className="bg-[#f1ead8] text-[#2b2a22] border border-[#5a4632]/40 border-t-[3px] border-t-[#5a4632] rounded-[8px] p-4 sm:p-5 space-y-4 text-sm">
          <div>
            <div className="font-bold text-[#2b2a22]">A Trusted Person</div>
            <div className="text-[#5a4632]">
              Call, text, or sit with a close friend, family member, mentor, or colleague who can
              be with you right now.
            </div>
          </div>

          <div className="border-t border-[#5a4632]/20 pt-3">
            <div className="font-bold text-[#2b2a22]">Local Crisis Helpline</div>
            <div className="text-[#5a4632]">
              Trained listeners are available 24/7, free and confidential:
              <ul className="mt-1.5 space-y-1 list-disc list-inside text-sm text-[#2b2a22]">
                <li><strong>US &amp; Canada:</strong> Call or text <strong>988</strong></li>
                <li><strong>United Kingdom:</strong> Call <strong>111</strong> (NHS) or <strong>116 123</strong> (Samaritans)</li>
                <li><strong>Australia:</strong> Call <strong>13 11 14</strong> (Lifeline)</li>
                <li>
                  <strong>International:</strong> Find your local helpline at{' '}
                  <a
                    href="https://findahelpline.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
                  >
                    findahelpline.com
                  </a>{' '}
                  or{' '}
                  <a
                    href="https://www.befrienders.org"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
                  >
                    befrienders.org
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="border-t border-[#5a4632]/20 pt-3">
            <div className="font-bold text-[#2b2a22]">Local Emergency Services</div>
            <div className="text-[#5a4632]">
              If you feel in immediate danger of hurting yourself or someone else, please dial your
              local emergency number (e.g. 911, 999, 112) or go to the nearest emergency room.
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          onClick={onBack}
          className="earthy-btn-secondary px-5 py-2.5 text-sm font-semibold"
        >
          Return to Check-in
        </button>
      </div>
    </div>
  );
}
