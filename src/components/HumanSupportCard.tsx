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
                <strong>Tele-MANAS:</strong>{' '}
                <a
                  href="tel:14416"
                  className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
                >
                  14416
                </a>{' '}
                or{' '}
                <a
                  href="tel:18008914416"
                  className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
                >
                  1-800-891-4416
                </a>
              </li>
              <li>
                <strong>KIRAN:</strong>{' '}
                <a
                  href="tel:18005990019"
                  className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
                >
                  1800-599-0019
                </a>
              </li>
              <li>
                <strong>Outside India:</strong>{' '}
                <a
                  href="https://findahelpline.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
                >
                  findahelpline.com
                </a>
              </li>
            </ul>
          </div>

          <p className="text-xs text-[#5a4632] border-t border-[#5a4632]/20 pt-2">
            If you or someone else is in immediate danger, please call{' '}
            <a
              href="tel:112"
              className="text-[#964f29] hover:text-[#6e371a] underline font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs"
            >
              112
            </a>{' '}
            or go to the nearest hospital.
          </p>
        </div>
      )}
    </section>
  );
}
