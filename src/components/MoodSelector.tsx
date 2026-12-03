'use client';

import React from 'react';
import { Mood } from '@/types';

export interface MoodSelectorProps {
  selectedMood: Mood | null;
  onSelectMood: (mood: Mood) => void;
}

const MOODS: { value: Mood; label: string; dot: string; description: string }[] = [
  {
    value: 'Anxious',
    label: 'Anxious',
    dot: 'bg-[#fde68a]',
    description: 'Thoughts feel restless or uneasy tonight.',
  },
  {
    value: 'Stressed',
    label: 'Stressed',
    dot: 'bg-[#fca5a5]',
    description: 'Carrying tension or tight deadline pressure.',
  },
  {
    value: 'Sad',
    label: 'Sad',
    dot: 'bg-[#7aa2ff]',
    description: 'Low energy, heavy-hearted, or subdued.',
  },
  {
    value: 'Overwhelmed',
    label: 'Overwhelmed',
    dot: 'bg-[#c4b5fd]',
    description: 'Too many demands pulling at once.',
  },
  {
    value: 'Okay',
    label: 'Okay',
    dot: 'bg-[#6ee7b7]',
    description: 'Steady tonight, seeking a quiet check-in.',
  },
];

export function MoodSelector({ selectedMood, onSelectMood }: MoodSelectorProps) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="radiogroup"
      aria-label="How are you feeling right now?"
    >
      {MOODS.map((mood) => {
        const isSelected = selectedMood === mood.value;
        return (
          <button
            key={mood.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelectMood(mood.value)}
            className={`
              text-left rounded-2xl border transition-all duration-300 motion-reduce:transition-none cursor-pointer
              focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1020] focus-visible:ring-[#7aa2ff]
              ${
                isSelected
                  ? 'basis-full px-4 py-3.5 bg-[#1b2548] border-[#7aa2ff] shadow-[0_0_24px_-8px_rgba(122,162,255,0.55)]'
                  : 'px-3.5 py-2.5 bg-[#0b1020]/70 border-[#2a3560] hover:border-[#7aa2ff]/60 hover:bg-[#1a2347]/70'
              }
            `}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className={`w-2 h-2 rounded-full ${mood.dot}`} />
                <span className="font-semibold text-sm text-[#e8ecff]">{mood.label}</span>
              </div>
              {isSelected && (
                <span className="text-[11px] font-semibold text-[#fde68a]">Selected</span>
              )}
            </div>

            {isSelected && (
              <p className="mt-1.5 text-xs text-[#9aa6d1] leading-relaxed">
                {mood.description}
              </p>
            )}
          </button>
        );
      })}
    </div>
  );
}
