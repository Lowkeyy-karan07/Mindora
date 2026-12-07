'use client';

import React from 'react';
import { Mood } from '@/types';

export function MindoraLeafMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M14 4c-4.5 3.6-6.8 7.6-6.8 11.4a6.8 6.8 0 0 0 13.6 0C20.8 11.6 18.5 7.6 14 4Z" />
      <path d="M14 9.5v14.5" />
      <path d="M14 14.5l3.2-2.6" />
      <path d="M14 17.8l-2.8-2.2" />
    </svg>
  );
}

export function FernSprig({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M7 31C11 22 18 13 28 6" />
      <path d="M12 24c-2.5-.5-4.2-2-4.8-4.2" />
      <path d="M14 22c2.8.2 4.8-.9 5.8-2.8" />
      <path d="M18 17c-2.4-.6-3.8-1.9-4.3-3.8" />
      <path d="M20 15c2.4.1 4.1-.8 4.9-2.4" />
      <path d="M23 11.5c-1.9-.6-2.9-1.7-3.2-3.2" />
    </svg>
  );
}

export function PineBranchMark({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 24c8-4 17-8 26-12" />
      <path d="M11 21l-3-6m3 6l1-7m-1 7l-5-3" />
      <path d="M19 17.5l-2.5-6m2.5 6l2-6.5m-2 6.5l4-3.5" />
      <path d="M26 14l-1.5-5m1.5 5l3-4.5" />
    </svg>
  );
}

export function AcornMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3c.3 1.3.1 2.2-.4 3" />
      <path d="M6.5 9.5c0-2.1 2.5-3.5 5.5-3.5s5.5 1.4 5.5 3.5H6.5Z" />
      <path d="M7.8 9.5v2.8c0 3.4 1.9 6.2 4.2 7.5 2.3-1.3 4.2-4.1 4.2-7.5V9.5" />
      <path d="M12 6v3.5" strokeOpacity="0.5" />
    </svg>
  );
}

export function MushroomMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 15c0-5 4-9 9-9s9 4 9 9H5Z" />
      <path d="M11.5 15v6.5a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2V15" />
      <circle cx="11" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="10.2" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function WavyLeafDivider({ className = 'w-full' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3 py-1 ${className}`} aria-hidden="true">
      <svg viewBox="0 0 180 14" className="flex-1 h-3 text-[#efe8d6]/25" fill="none" preserveAspectRatio="none">
        <path
          d="M0 7 C 22 2, 38 12, 60 7 C 82 2, 98 12, 120 7 C 142 2, 158 12, 180 7"
          stroke="currentColor"
          strokeWidth="1.25"
        />
      </svg>
      <svg viewBox="0 0 24 14" className="w-6 h-3.5 text-[#8aa66b] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.4">
        <path d="M2 7c4-4.5 10-4.5 14 0-4 4.5-10 4.5-14 0Z" />
        <path d="M16 7h6" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 180 14" className="flex-1 h-3 text-[#efe8d6]/25" fill="none" preserveAspectRatio="none">
        <path
          d="M0 7 C 22 12, 38 2, 60 7 C 82 12, 98 2, 120 7 C 142 12, 158 2, 180 7"
          stroke="currentColor"
          strokeWidth="1.25"
        />
      </svg>
    </div>
  );
}

export function MoodBotanicalGlyph({ mood, className = 'w-7 h-7' }: { mood: Mood; className?: string }) {
  switch (mood) {
    case 'Anxious':
      return (
        <svg className={className} viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M6 14.5h12.5a3.2 3.2 0 0 0 .4-6.3 4.8 4.8 0 0 0-9.1-1.3A3.5 3.5 0 0 0 6 14.5Z" />
          <path d="M5 18.5c2.2-1.5 4.4 1.5 6.6 0s4.4 1.5 6.6 0" strokeOpacity="0.85" />
        </svg>
      );
    case 'Stressed':
      return (
        <svg className={className} viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14.5 3.5L7.5 14h5l-1.2 8.5 7.2-10.5h-5l1-8.5Z" />
        </svg>
      );
    case 'Sad':
      return (
        <svg className={className} viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 4.5c3.8 4.6 5.8 7.8 5.8 10.6a5.8 5.8 0 1 1-11.6 0C7.2 12.3 9.2 9.1 13 4.5Z" />
          <path d="M10.2 15.5a2.8 2.8 0 0 0 2.8 2.6" strokeOpacity="0.8" />
        </svg>
      );
    case 'Overwhelmed':
      return (
        <svg className={className} viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true">
          <circle cx="13" cy="13" r="2.6" />
          <circle cx="13" cy="13" r="6.2" strokeDasharray="3 2" />
          <circle cx="13" cy="13" r="9.6" strokeOpacity="0.5" />
        </svg>
      );
    case 'Okay':
    default:
      return (
        <svg className={className} viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M13 21V9.5" />
          <path d="M13 13c-3.8-.3-5.8-2.6-5.8-5.5 3.2.2 5.4 2.1 5.8 5.5Z" />
          <path d="M13 15.5c3.5-.3 5.3-2.3 5.3-5-3 .2-4.9 1.9-5.3 5Z" />
        </svg>
      );
  }
}
