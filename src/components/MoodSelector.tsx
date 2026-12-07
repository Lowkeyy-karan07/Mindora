'use client';

import React from 'react';
import { Mood, MOODS } from '@/types';
import { MoodBotanicalGlyph } from './BotanicalMarks';

interface MoodSelectorProps {
  selectedMood: Mood | null;
  onSelectMood: (mood: Mood) => void;
}

interface MoodConfig {
  mood: Mood;
  label: string;
  description: string;
  glyphColor: string;
  dotBg: string;
}

const MOOD_CONFIGS: Record<Mood, MoodConfig> = {
  Anxious: {
    mood: 'Anxious',
    label: 'Anxious',
    description: 'Racing thoughts, nerves, tension',
    glyphColor: 'text-[#d9b43a]',
    dotBg: 'bg-[#c9a227]',
  },
  Stressed: {
    mood: 'Stressed',
    label: 'Stressed',
    description: 'Pressure, tight shoulders, busy mind',
    glyphColor: 'text-[#d98457]',
    dotBg: 'bg-[#b5653a]',
  },
  Sad: {
    mood: 'Sad',
    label: 'Sad',
    description: 'Heavy heart, low energy, quiet gloom',
    glyphColor: 'text-[#8eb0c9]',
    dotBg: 'bg-[#6f8aa0]',
  },
  Overwhelmed: {
    mood: 'Overwhelmed',
    label: 'Overwhelmed',
    description: 'Too much to carry, scattered',
    glyphColor: 'text-[#b5a3ca]',
    dotBg: 'bg-[#7a6a8a]',
  },
  Okay: {
    mood: 'Okay',
    label: 'Okay',
    description: 'Steady, centered, open to care',
    glyphColor: 'text-[#8aa66b]',
    dotBg: 'bg-[#8aa66b]',
  },
};

export function MoodSelector({ selectedMood, onSelectMood }: MoodSelectorProps) {
  return (
    <div
      className="grid grid-cols-2 sm:grid-cols-5 gap-3"
      role="radiogroup"
      aria-label="Select your current mood"
    >
      {MOODS.map((mood, index) => {
        const config = MOOD_CONFIGS[mood];
        const isSelected = selectedMood === mood;
        const radiusClass =
          index % 2 === 0
            ? 'rounded-tl-[10px] rounded-tr-[6px] rounded-br-[12px] rounded-bl-[7px]'
            : 'rounded-tl-[7px] rounded-tr-[11px] rounded-br-[6px] rounded-bl-[10px]';

        return (
          <button
            key={mood}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onSelectMood(mood)}
            className={`
              relative flex flex-col items-start sm:items-center justify-between p-4 text-left sm:text-center
              transition-colors duration-150 motion-reduce:transition-none cursor-pointer
              focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#1f2a22] focus-visible:ring-[#c9a227]
              ${radiusClass}
              ${
                isSelected
                  ? 'bg-[#2f4135] border-2 border-[#b5653a] text-[#efe8d6]'
                  : 'bg-[#26352b] border-[1.5px] border-[rgba(239,232,214,0.2)] hover:border-[rgba(239,232,214,0.4)] text-[#efe8d6]'
              }
            `}
          >
            <div className="w-full flex items-center justify-between sm:justify-center mb-2">
              <span className={config.glyphColor}>
                <MoodBotanicalGlyph mood={mood} className="w-7 h-7" />
              </span>
              {isSelected && (
                <span
                  aria-hidden="true"
                  className="sm:hidden inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-[#964f29] text-[#efe8d6] text-[11px] font-bold"
                >
                  ✓
                </span>
              )}
            </div>

            <div className="w-full">
              <div className="font-bold text-sm sm:text-base tracking-tight text-[#efe8d6] mb-0.5 flex items-center sm:justify-center gap-1.5">
                <span className={`inline-block w-2 h-2 rounded-full ${config.dotBg}`} aria-hidden="true" />
                <span>{config.label}</span>
              </div>
              <div className="text-xs leading-snug text-[#b9bfa9] hidden sm:block">
                {config.description}
              </div>
            </div>

            {isSelected && (
              <span
                aria-hidden="true"
                className="hidden sm:inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-[#964f29] text-[#efe8d6] text-[11px] font-bold absolute top-2 right-2 border border-[#6e371a]"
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
