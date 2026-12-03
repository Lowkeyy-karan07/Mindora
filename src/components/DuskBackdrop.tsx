'use client';

import React, { useEffect, useState } from 'react';
import { Mood } from '@/types';

const MOOD_GRADIENTS: Record<Mood | 'default', { top: string; mid: string; bottom: string; glow: string }> = {
  default: {
    top: '#1e1b4b',
    mid: '#311a69',
    bottom: '#4c1d95',
    glow: 'rgba(244, 114, 182, 0.22)',
  },
  Anxious: {
    top: '#1e1b4b',
    mid: '#371d68',
    bottom: '#581c87',
    glow: 'rgba(244, 114, 182, 0.3)',
  },
  Stressed: {
    top: '#1f1647',
    mid: '#431458',
    bottom: '#6d1b65',
    glow: 'rgba(251, 146, 60, 0.28)',
  },
  Sad: {
    top: '#171b45',
    mid: '#232869',
    bottom: '#3b2478',
    glow: 'rgba(99, 102, 241, 0.3)',
  },
  Overwhelmed: {
    top: '#191a4a',
    mid: '#2b2574',
    bottom: '#46218a',
    glow: 'rgba(139, 92, 246, 0.32)',
  },
  Okay: {
    top: '#241b54',
    mid: '#47227a',
    bottom: '#6b2780',
    glow: 'rgba(251, 146, 60, 0.26)',
  },
};

export const DUSK_MOOD_EVENT = 'mindora-dusk-mood';

export function emitDuskMoodGradient(mood: Mood | null) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DUSK_MOOD_EVENT, { detail: mood || 'default' }));
  }
}

export function DuskBackdrop() {
  const [activeMood, setActiveMood] = useState<Mood | 'default'>('default');
  const [offset, setOffset] = useState({ x: 0, y: 0, scrollY: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(mq.matches);
    syncMotion();
    mq.addEventListener('change', syncMotion);

    const onMoodChange = (e: Event) => {
      const detail = (e as CustomEvent<Mood | 'default'>).detail;
      setActiveMood(detail || 'default');
    };
    window.addEventListener(DUSK_MOOD_EVENT, onMoodChange);

    return () => {
      mq.removeEventListener('change', syncMotion);
      window.removeEventListener(DUSK_MOOD_EVENT, onMoodChange);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) {
      setOffset({ x: 0, y: 0, scrollY: 0 });
      return;
    }

    const handlePointer = (e: PointerEvent) => {
      const nx = e.clientX / Math.max(window.innerWidth, 1) - 0.5;
      const ny = e.clientY / Math.max(window.innerHeight, 1) - 0.5;
      setOffset((prev) => ({ ...prev, x: nx, y: ny }));
    };

    const handleScroll = () => {
      setOffset((prev) => ({ ...prev, scrollY: Math.min(window.scrollY, 500) }));
    };

    window.addEventListener('pointermove', handlePointer, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointer);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [reducedMotion]);

  const palette = MOOD_GRADIENTS[activeMood] || MOOD_GRADIENTS.default;

  const moonTransform = reducedMotion
    ? 'none'
    : `translate3d(${offset.x * -14}px, ${offset.y * -10 + offset.scrollY * 0.04}px, 0)`;
  const backMountTransform = reducedMotion
    ? 'none'
    : `translate3d(${offset.x * -10}px, ${offset.scrollY * 0.05}px, 0)`;
  const midMountTransform = reducedMotion
    ? 'none'
    : `translate3d(${offset.x * 12}px, ${offset.scrollY * 0.08}px, 0)`;
  const foreMountTransform = reducedMotion
    ? 'none'
    : `translate3d(${offset.x * 20}px, ${offset.scrollY * 0.11}px, 0)`;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none"
      style={{
        background: `linear-gradient(170deg, ${palette.top} 0%, ${palette.mid} 54%, ${palette.bottom} 100%)`,
        transition: reducedMotion ? 'none' : 'background 800ms ease',
      }}
    >
      {/* Sunset horizon glow */}
      <div
        className="absolute inset-x-0 bottom-20 h-96 blur-3xl transition-colors duration-700 motion-reduce:transition-none"
        style={{
          background: `radial-gradient(ellipse at 70% 60%, ${palette.glow}, rgba(99, 102, 241, 0.14) 48%, transparent 75%)`,
        }}
      />

      {/* Twinkling sky stars */}
      <svg
        className="absolute inset-0 w-full h-full opacity-55"
        viewBox="0 0 1200 800"
        preserveAspectRatio="xMidYMid slice"
      >
        <g fill="#f5f3ff">
          <circle cx="110" cy="85" r="1.5" opacity="0.7" />
          <circle cx="240" cy="140" r="1.2" opacity="0.5" />
          <circle cx="380" cy="68" r="1.8" opacity="0.8" />
          <circle cx="520" cy="120" r="1.1" opacity="0.5" />
          <circle cx="670" cy="74" r="1.6" opacity="0.7" />
          <circle cx="810" cy="155" r="1.3" opacity="0.6" />
          <circle cx="960" cy="95" r="2" opacity="0.85" />
          <circle cx="1090" cy="180" r="1.3" opacity="0.55" />
          <circle cx="170" cy="240" r="1.2" opacity="0.45" />
          <circle cx="445" cy="215" r="1.4" opacity="0.5" />
          <circle cx="745" cy="230" r="1.1" opacity="0.45" />
          <circle cx="1020" cy="260" r="1.5" opacity="0.6" />
        </g>
      </svg>

      {/* Twilight Moon with Parallax */}
      <div
        className="absolute top-12 right-8 sm:right-20 w-24 h-24 sm:w-32 sm:h-32 transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: moonTransform }}
      >
        <svg viewBox="0 0 140 140" className="w-full h-full">
          <defs>
            <radialGradient id="duskMoonGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fde68a" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#f472b6" stopOpacity="0.2" />
              <stop offset="100%" stopColor="#4c1d95" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="duskMoonDisc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff7ed" />
              <stop offset="65%" stopColor="#fbcfe8" />
              <stop offset="100%" stopColor="#fdba74" />
            </linearGradient>
          </defs>
          <circle cx="70" cy="70" r="66" fill="url(#duskMoonGlow)" />
          <circle cx="70" cy="70" r="28" fill="url(#duskMoonDisc)" />
          <circle cx="62" cy="63" r="5" fill="#f9a8d4" opacity="0.25" />
          <circle cx="78" cy="77" r="7" fill="#fb923c" opacity="0.18" />
        </svg>
      </div>

      {/* Far Mountain Range */}
      <svg
        className="absolute -bottom-2 -left-6 w-[110%] h-[38vh] min-h-[230px] transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: backMountTransform }}
        viewBox="0 0 1200 320"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="duskFarMount" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#312e81" stopOpacity="0.72" />
          </linearGradient>
        </defs>
        <path
          d="M0,210 L130,130 L265,188 L420,95 L590,175 L760,82 L945,168 L1085,112 L1200,155 L1200,320 L0,320 Z"
          fill="url(#duskFarMount)"
        />
      </svg>

      {/* Mid Mountain Silhouette */}
      <svg
        className="absolute -bottom-2 -left-6 w-[112%] h-[30vh] min-h-[190px] transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: midMountTransform }}
        viewBox="0 0 1200 280"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="duskMidMount" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#4338ca" stopOpacity="0.58" />
            <stop offset="100%" stopColor="#24155c" stopOpacity="0.88" />
          </linearGradient>
        </defs>
        <path
          d="M0,185 L180,108 L355,170 L520,122 L695,182 L880,104 L1065,165 L1200,126 L1200,280 L0,280 Z"
          fill="url(#duskMidMount)"
        />
      </svg>

      {/* Foreground Mountain & Calm Twilight Lake */}
      <svg
        className="absolute -bottom-2 -left-6 w-[114%] h-[22vh] min-h-[140px] transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{ transform: foreMountTransform }}
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="duskLake" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1e1b4b" stopOpacity="0.92" />
            <stop offset="55%" stopColor="#312e81" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#19133d" stopOpacity="0.96" />
          </linearGradient>
        </defs>
        <path
          d="M0,125 L165,68 L330,132 L630,132 L855,64 L1045,120 L1200,82 L1200,220 L0,220 Z"
          fill="url(#duskLake)"
        />
        {/* Lake shimmer lines */}
        <path
          d="M360,162 Q480,158 600,162 M430,182 Q560,178 690,182 M510,200 Q630,197 760,200"
          stroke="#f472b6"
          strokeOpacity="0.28"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  );
}
