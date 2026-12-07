'use client';

import React, { useState } from 'react';
import { PineBranchMark } from './BotanicalMarks';

interface HumanSupportCardProps {
  compact?: boolean;
}

/**
 * Verified human & crisis support resources directly accessible without completing any exercises first.
 * Does not fabricate local providers, counselor directories, or appointment booking.
 */
export function HumanSupportCard({ compact = false }: HumanSupportCardProps) {
  const [open, setOpen] = useState(false);

  return (
    <section
      aria-label="Additional human support"
      className="forest-glass p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <PineBranchMark className="w-5 h-5 text-[#8aa66b] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-[#efe8d6]">
              Prefer talking to a real person?
            </h2>
            {!compact && (
              <p className="text-xs text-[#b9bfa9]">
                Verified support lines &amp; human resources are always open — no exercise required first.
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="earthy-btn-secondary px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
        >
          {open ? 'Hide human support' : 'View human support resources'}
        </button>
      </div>

      {open && (
        <div className="bg-[#f1ead8] text-[#2b2a22] border border-[#5a4632]/35 border-t-[3px] border-t-[#5a4632] rounded-[8px] p-4 space-y-3 text-xs sm:text-sm">
          <div>
            <div className="font-bold text-[#2b2a22]">Trusted People &amp; Institutional Services</div>
            <p className="text-[#5a4632] mt-0.5">
              Consider reaching out directly to a trusted friend or family member, your school or university
              counseling center, an employer Employee Assistance Program (EAP), or your primary care doctor.
            </p>
          </div>

          <div className="border-t border-[#5a4632]/20 pt-2.5">
            <div className="font-bold text-[#2b2a22]">Free Confidential Crisis &amp; Listening Helplines (24/7)</div>
            <ul className="mt-1.5 space-y-1 list-disc list-inside text-[#2b2a22]">
              <li>
                <strong>US &amp; Canada:</strong> Call or text <strong>988</strong> (Suicide &amp; Crisis Lifeline)
              </li>
              <li>
                <strong>United Kingdom:</strong> Call <strong>111</strong> (NHS) or <strong>116 123</strong> (Samaritans)
              </li>
              <li>
                <strong>Australia:</strong> Call <strong>13 11 14</strong> (Lifeline)
              </li>
              <li>
                <strong>Worldwide directories:</strong>{' '}
                <a
                  href="https://findahelpline.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#964f29] hover:text-[#6e371a] underline font-semibold"
                >
                  findahelpline.com
                </a>{' '}
                or{' '}
                <a
                  href="https://www.befrienders.org"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#964f29] hover:text-[#6e371a] underline font-semibold"
                >
                  befrienders.org
                </a>
              </li>
            </ul>
          </div>

          <p className="text-xs text-[#5a4632] border-t border-[#5a4632]/20 pt-2">
            If you or someone else is in immediate danger, contact your local emergency number (e.g. 911, 999, 112).
          </p>
        </div>
      )}
    </section>
  );
}
