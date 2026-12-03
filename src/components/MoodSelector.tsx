'use client';

import React, { useState } from 'react';
import { Mood, MOODS } from '@/types';

interface MoodSelectorProps {
  selectedMood: Mood | null;
  onSelectMood: (mood: Mood) => void;
}

interface MoodConfig {
  mood: Mood;
  label: string;
  description: string;
  activeClass: string;
  rippleClass: string;
  checkBg: string;
  iconColor: string;
  icon: React.ReactNode;
}

const MOOD_CONFIGS: Record<Mood, MoodConfig> = {
  Anxious: {
    mood: 'Anxious',
    label: 'Anxious',
    description: 'Racing thoughts, nerves, tension',
    activeClass:
      'border-amber-300/80 bg-amber-400/15 -translate-y-1.5 shadow-[0_10px_28px_-4px_rgba(251,191,36,0.42)] ring-2 ring-amber-300/60',
    rippleClass: 'bg-amber-300/35',
    checkBg: 'bg-amber-300 text-[#0b2a22]',
    iconColor: 'text-amber-300',
    icon: (
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path strokeLinecap="round" d="M4 10c2-3 5-3 7 0s5 3 7 0" />
        <path strokeLinecap="round" d="M3 15c2.5-2.5 5.5-2.5 8 0s5.5 2.5 9 0" opacity="0.8" />
        <circle cx="19" cy="6" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  Stressed: {
    mood: 'Stressed',
    label: 'Stressed',
    description: 'Pressure, tight shoulders, busy mind',
    activeClass:
      'border-violet-300/80 bg-violet-400/15 -translate-y-1.5 shadow-[0_10px_28px_-4px_rgba(167,139,250,0.42)] ring-2 ring-violet-300/60',
    rippleClass: 'bg-violet-300/35',
    checkBg: 'bg-violet-300 text-[#0b2a22]',
    iconColor: 'text-violet-300',
    icon: (
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M13 3 6.5 13h5l-1 8L17.5 11h-5L13 3z" />
      </svg>
    ),
  },
  Sad: {
    mood: 'Sad',
    label: 'Sad',
    description: 'Heavy heart, low energy, quiet gloom',
    activeClass:
      'border-sky-300/80 bg-sky-400/15 -translate-y-1.5 shadow-[0_10px_28px_-4px_rgba(56,189,248,0.42)] ring-2 ring-sky-300/60',
    rippleClass: 'bg-sky-300/35',
    checkBg: 'bg-sky-300 text-[#0b2a22]',
    iconColor: 'text-sky-300',
    icon: (
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4c3.5 4.2 5.5 7.4 5.5 10.2a5.5 5.5 0 1 1-11 0C6.5 11.4 8.5 8.2 12 4z" />
        <path strokeLinecap="round" d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" opacity="0.8" />
      </svg>
    ),
  },
  Overwhelmed: {
    mood: 'Overwhelmed',
    label: 'Overwhelmed',
    description: 'Too much to carry, scattered',
    activeClass:
      'border-[#6ee7b7]/85 bg-[#6ee7b7]/15 -translate-y-1.5 shadow-[0_10px_28px_-4px_rgba(110,231,183,0.42)] ring-2 ring-[#6ee7b7]/60',
    rippleClass: 'bg-[#6ee7b7]/35',
    checkBg: 'bg-[#6ee7b7] text-[#0b2a22]',
    iconColor: 'text-[#6ee7b7]',
    icon: (
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <circle cx="12" cy="12" r="6.5" opacity="0.65" />
        <circle cx="12" cy="12" r="9.5" opacity="0.35" />
      </svg>
    ),
  },
  Okay: {
    mood: 'Okay',
    label: 'Okay',
    description: 'Steady, centered, open to care',
    activeClass:
      'border-[#a3e635]/85 bg-[#a3e635]/15 -translate-y-1.5 shadow-[0_10px_28px_-4px_rgba(163,230,53,0.42)] ring-2 ring-[#a3e635]/60',
    rippleClass: 'bg-[#a3e635]/35',
    checkBg: 'bg-[#a3e635] text-[#0b2a22]',
    iconColor: 'text-[#a3e635]',
    icon: (
      <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4C8 8 6.5 11 6.5 14a5.5 5.5 0 0 0 11 0c0-3-1.5-6-5.5-10z" />
        <path strokeLinecap="round" d="M12 9.5V19" opacity="0.85" />
      </svg>
    ),
  },
};

export function MoodSelector({ selectedMood, onSelectMood }: MoodSelectorProps) {
  const [rippleState, setRippleState] = useState<{ mood: Mood; id: number } | null>(null);

  const handleSelect = (mood: Mood) => {
    setRippleState({ mood, id: Date.now() });
    onSelectMood(mood);
  };

  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-5 gap-3"
      role="radiogroup"
      aria-label="Select your current mood"
    >
      {MOODS.map((mood) => {
        const config = MOOD_CONFIGS[mood];
        const isSelected = selectedMood === mood;
        const showRipple = rippleState?.mood === mood;

        return (
          <button
            key={mood}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => handleSelect(mood)}
            className={`
              relative overflow-hidden flex flex-col items-center justify-between p-4 rounded-[24px] sm:rounded-[28px] border text-center backdrop-blur-md
              transition-all duration-200 ease-out motion-reduce:transition-none motion-reduce:transform-none
              focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b2a22] focus-visible:ring-[#a3e635]
              ${
                isSelected
                  ? config.activeClass
                  : 'bg-white/[0.08] border-white/15 hover:bg-white/[0.12] hover:border-white/30 hover:-translate-y-0.5 text-[#ecfdf5]'
              }
            `}
          >
            {/* Soft spreading ripple on tap */}
            {showRipple && (
              <span
                key={rippleState.id}
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 m-auto w-20 h-20 rounded-full mindora-ripple motion-reduce:hidden ${config.rippleClass}`}
              />
            )}

            <div className={`relative z-10 mb-2 transition-transform duration-200 motion-reduce:transform-none ${config.iconColor} ${isSelected ? 'scale-110' : ''}`}>
              {config.icon}
            </div>

            <div className="relative z-10 font-bold text-sm sm:text-base tracking-tight text-[#ecfdf5] mb-1">
              {config.label}
            </div>

            <div className="relative z-10 text-[11px] leading-snug text-[#a7c4b8] hidden sm:block">
              {config.description}
            </div>

            {isSelected && (
              <span
                aria-hidden="true"
                className={`absolute top-2.5 right-2.5 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-extrabold shadow-md ${config.checkBg}`}
              >
                ✓
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
