'use client';

import React from 'react';
import { Mood } from '@/types';

export interface MoodSelectorProps {
  selectedMood: Mood | null;
  onSelectMood: (mood: Mood) => void;
}

interface MoodOption {
  value: Mood;
  label: string;
  description: string;
  accentGlow: string;
  activeBorder: string;
  renderScene: (active: boolean) => React.ReactNode;
}

const MOODS: MoodOption[] = [
  {
    value: 'Anxious',
    label: 'Anxious',
    description: 'Stormy & restless',
    accentGlow: 'from-[#f472b6]/30 via-[#6366f1]/25 to-[#311b69]/40',
    activeBorder: 'border-[#f472b6] ring-2 ring-[#f472b6]/60',
    renderScene: (active) => (
      <svg viewBox="0 0 80 56" className="w-full h-12" aria-hidden="true">
        <defs>
          <linearGradient id="sceneAnxiousSky" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#312e81" />
            <stop offset="100%" stopColor="#831843" stopOpacity={active ? '0.85' : '0.55'} />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="76" height="52" rx="12" fill="url(#sceneAnxiousSky)" />
        {/* Storm cloud */}
        <path
          d="M23 33h32a8 8 0 0 0 1-16 11 11 0 0 0-21-3 9 9 0 0 0-14 8 6.5 6.5 0 0 0 2 11Z"
          fill="#c4b5fd"
          fillOpacity={active ? '0.95' : '0.82'}
        />
        <path d="M29 39l-2 5M40 39l-2 6M50 39l-2 5" stroke="#f472b6" strokeWidth="2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    value: 'Stressed',
    label: 'Stressed',
    description: 'Charged & tight',
    accentGlow: 'from-[#fb923c]/30 via-[#f472b6]/25 to-[#431458]/40',
    activeBorder: 'border-[#fb923c] ring-2 ring-[#fb923c]/60',
    renderScene: (active) => (
      <svg viewBox="0 0 80 56" className="w-full h-12" aria-hidden="true">
        <defs>
          <linearGradient id="sceneStressedSky" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#431458" />
            <stop offset="100%" stopColor="#9a3412" stopOpacity={active ? '0.8' : '0.5'} />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="76" height="52" rx="12" fill="url(#sceneStressedSky)" />
        {/* Horizon ridge */}
        <path d="M2 44 L22 34 L42 41 L60 32 L78 40 L78 54 L2 54 Z" fill="#1e1b4b" fillOpacity="0.65" />
        {/* Lightning bolt */}
        <path
          d="M44 10 L32 28 H41 L36 44 L51 24 H42 L44 10 Z"
          fill="#fb923c"
          stroke="#fff7ed"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    value: 'Sad',
    label: 'Sad',
    description: 'Rainy & quiet',
    accentGlow: 'from-[#6366f1]/35 via-[#3b2478]/35 to-[#171b45]/45',
    activeBorder: 'border-[#818cf8] ring-2 ring-[#818cf8]/60',
    renderScene: (active) => (
      <svg viewBox="0 0 80 56" className="w-full h-12" aria-hidden="true">
        <defs>
          <linearGradient id="sceneSadSky" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1e1b4b" />
            <stop offset="100%" stopColor="#3730a3" stopOpacity={active ? '0.9' : '0.65'} />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="76" height="52" rx="12" fill="url(#sceneSadSky)" />
        {/* Soft dusk rain streaks */}
        <g stroke="#c4b5fd" strokeWidth="1.8" strokeLinecap="round" opacity="0.88">
          <path d="M22 14l-3 9M35 12l-3 10M49 15l-3 9M61 13l-3 10M28 29l-3 9M44 28l-3 9M57 30l-3 8" />
        </g>
        {/* Puddle ripple */}
        <ellipse cx="40" cy="46" rx="18" ry="3.5" stroke="#818cf8" strokeWidth="1.3" fill="none" opacity="0.7" />
      </svg>
    ),
  },
  {
    value: 'Overwhelmed',
    label: 'Overwhelmed',
    description: 'High swirling tide',
    accentGlow: 'from-[#8b5cf6]/35 via-[#6366f1]/25 to-[#1e1b4b]/45',
    activeBorder: 'border-[#c4b5fd] ring-2 ring-[#c4b5fd]/60',
    renderScene: (active) => (
      <svg viewBox="0 0 80 56" className="w-full h-12" aria-hidden="true">
        <defs>
          <linearGradient id="sceneWavesSky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#311a69" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity={active ? '0.85' : '0.55'} />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="76" height="52" rx="12" fill="url(#sceneWavesSky)" />
        {/* Cresting waves */}
        <path
          d="M2 31 Q16 20 30 30 T58 29 T78 30 L78 54 L2 54 Z"
          fill="#6366f1"
          fillOpacity="0.6"
        />
        <path
          d="M2 39 Q18 29 34 38 T64 37 T78 39 L78 54 L2 54 Z"
          fill="#c4b5fd"
          fillOpacity="0.32"
        />
        <path
          d="M12 24 C20 18, 28 22, 34 25"
          stroke="#f5f3ff"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
          opacity="0.7"
        />
      </svg>
    ),
  },
  {
    value: 'Okay',
    label: 'Okay',
    description: 'Gentle evening glow',
    accentGlow: 'from-[#f472b6]/30 via-[#fb923c]/25 to-[#47227a]/40',
    activeBorder: 'border-[#f472b6] ring-2 ring-[#fb923c]/60',
    renderScene: (active) => (
      <svg viewBox="0 0 80 56" className="w-full h-12" aria-hidden="true">
        <defs>
          <linearGradient id="sceneOkaySky" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#f472b6" stopOpacity={active ? '0.65' : '0.42'} />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="76" height="52" rx="12" fill="url(#sceneOkaySky)" />
        {/* Setting moon / horizon hill */}
        <circle cx="58" cy="18" r="7" fill="#fde68a" fillOpacity="0.75" />
        <path d="M2 42 Q40 31 78 42 L78 54 L2 54 Z" fill="#1e1b4b" fillOpacity="0.72" />
        {/* Tender sprout */}
        <path d="M40 42 V24" stroke="#fbcfe8" strokeWidth="2.2" strokeLinecap="round" />
        <path
          d="M40 28 C40 21, 50 18, 51 25 C46 29, 42 29, 40 28 Z"
          fill="#fb923c"
          fillOpacity="0.92"
        />
        <path
          d="M40 31 C40 24, 30 22, 29 28 C34 32, 38 32, 40 31 Z"
          fill="#f472b6"
          fillOpacity="0.92"
        />
      </svg>
    ),
  },
];

export function MoodSelector({ selectedMood, onSelectMood }: MoodSelectorProps) {
  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3"
      role="radiogroup"
      aria-label="How are you feeling right now?"
    >
      {MOODS.map((mood, idx) => {
        const isSelected = selectedMood === mood.value;
        return (
          <button
            key={mood.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelectMood(mood.value)}
            className={`
              group relative flex flex-col items-stretch text-left p-2.5 rounded-2xl border
              transition-all duration-300 motion-reduce:transition-none cursor-pointer
              focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1e1b4b] focus-visible:ring-[#f472b6]
              ${idx === 4 ? 'col-span-2 sm:col-span-1' : ''}
              ${
                isSelected
                  ? `bg-gradient-to-b ${mood.accentGlow} ${mood.activeBorder} -translate-y-0.5 shadow-lg shadow-indigo-950/50`
                  : 'bg-white/10 border-white/15 hover:bg-white/15 hover:border-white/30'
              }
            `}
          >
            {/* Scene Illustration */}
            <div className="w-full overflow-hidden rounded-xl mb-2 border border-white/10">
              {mood.renderScene(isSelected)}
            </div>

            <div className="flex items-center justify-between gap-1 px-0.5">
              <span className="font-semibold text-sm text-[#f5f3ff]">
                {mood.label}
              </span>
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] text-[#1e1b4b] text-[10px] font-extrabold flex items-center justify-center shrink-0"
                >
                  ✓
                </span>
              )}
            </div>

            <span className="text-[11px] text-[#c4b5fd] px-0.5 leading-tight mt-0.5">
              {mood.description}
            </span>
          </button>
        );
      })}
    </div>
  );
}
