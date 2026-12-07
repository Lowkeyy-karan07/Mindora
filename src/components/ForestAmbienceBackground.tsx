'use client';

import React, { useEffect, useState } from 'react';

const AMBIENCE_EVENT = 'mindora-forest-ambience';
const BREATH_PHASE_EVENT = 'mindora-breath-phase';
const AMBIENCE_STORAGE_KEY = 'mindora_forest_ambience';

interface FallingLeaf {
  id: number;
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  sway: string;
  color: string;
}

interface PollenSpeck {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: string;
  delay: string;
}

const FALLING_LEAVES: FallingLeaf[] = [
  { id: 1, left: '9%', size: 18, duration: '24s', delay: '0s', opacity: 0.22, sway: '18px', color: '#8aa66b' },
  { id: 2, left: '26%', size: 14, duration: '29s', delay: '-7s', opacity: 0.19, sway: '-16px', color: '#b5653a' },
  { id: 3, left: '47%', size: 20, duration: '27s', delay: '-13s', opacity: 0.2, sway: '22px', color: '#c9a227' },
  { id: 4, left: '66%', size: 15, duration: '25s', delay: '-5s', opacity: 0.18, sway: '-20px', color: '#6b8f4e' },
  { id: 5, left: '84%', size: 18, duration: '31s', delay: '-15s', opacity: 0.21, sway: '14px', color: '#b5653a' },
];

const POLLEN_SPECKS: PollenSpeck[] = [
  { id: 1, left: '16%', top: '28%', size: 3, duration: '9s', delay: '0s' },
  { id: 2, left: '37%', top: '58%', size: 3, duration: '11s', delay: '-3s' },
  { id: 3, left: '54%', top: '34%', size: 4, duration: '10s', delay: '-5s' },
  { id: 4, left: '74%', top: '52%', size: 3, duration: '12s', delay: '-2s' },
  { id: 5, left: '88%', top: '24%', size: 3, duration: '8.5s', delay: '-4s' },
];

function getInitialAmbienceState(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(AMBIENCE_STORAGE_KEY);
    if (saved === 'off') return false;
  } catch {
    // ignore storage restrictions
  }
  return true;
}

export function ForestAmbienceToggle() {
  const [enabled, setEnabled] = useState<boolean>(true);

  useEffect(() => {
    const id = setTimeout(() => setEnabled(getInitialAmbienceState()), 0);
    return () => clearTimeout(id);
  }, []);

  const handleToggle = () => {
    const next = !enabled;
    setEnabled(next);
    try {
      window.localStorage.setItem(AMBIENCE_STORAGE_KEY, next ? 'on' : 'off');
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent(AMBIENCE_EVENT, { detail: next }));
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={enabled}
      aria-label={enabled ? 'Disable forest ambience' : 'Enable forest ambience'}
      className={`inline-flex items-center gap-2 px-3 py-1 rounded-[6px] border text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] cursor-pointer ${
        enabled
          ? 'bg-[#2a3a2f] border-[#8aa66b]/55 text-[#efe8d6]'
          : 'bg-[#1f2a22] border-[rgba(239,232,214,0.2)] text-[#b9bfa9] hover:text-[#efe8d6]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full ${enabled ? 'bg-[#8aa66b]' : 'bg-[#b9bfa9]/45'}`}
      />
      <span>Ambience</span>
    </button>
  );
}

export function ForestAmbienceBackground() {
  const [enabled, setEnabled] = useState<boolean>(true);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(false);
  const [breathOpen, setBreathOpen] = useState<boolean>(false);
  const [pointerOffset, setPointerOffset] = useState<number>(0);

  useEffect(() => {
    const initId = setTimeout(() => setEnabled(getInitialAmbienceState()), 0);

    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseMq = window.matchMedia('(pointer: coarse)');

    const syncPrefs = () => {
      setReducedMotion(motionMq.matches);
      setIsTouchDevice(coarseMq.matches);
    };
    const mqId = setTimeout(syncPrefs, 0);

    const syncVisibility = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', syncVisibility);

    motionMq.addEventListener('change', syncPrefs);
    coarseMq.addEventListener('change', syncPrefs);

    const onToggle = (e: Event) => {
      setEnabled(Boolean((e as CustomEvent<boolean>).detail));
    };
    const onBreathPhase = (e: Event) => {
      setBreathOpen(Boolean((e as CustomEvent<boolean>).detail));
    };

    window.addEventListener(AMBIENCE_EVENT, onToggle);
    window.addEventListener(BREATH_PHASE_EVENT, onBreathPhase);

    return () => {
      clearTimeout(initId);
      clearTimeout(mqId);
      document.removeEventListener('visibilitychange', syncVisibility);
      motionMq.removeEventListener('change', syncPrefs);
      coarseMq.removeEventListener('change', syncPrefs);
      window.removeEventListener(AMBIENCE_EVENT, onToggle);
      window.removeEventListener(BREATH_PHASE_EVENT, onBreathPhase);
    };
  }, []);

  useEffect(() => {
    if (!enabled || reducedMotion || isTouchDevice) return;

    const handlePointerMove = (e: PointerEvent) => {
      const norm = e.clientX / Math.max(window.innerWidth, 1) - 0.5;
      setPointerOffset(Math.round(norm * 22));
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [enabled, reducedMotion, isTouchDevice]);

  return (
    <div
      aria-hidden="true"
      data-ambience={enabled ? 'on' : 'off'}
      data-paused={isTabHidden ? 'true' : 'false'}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Distant matte pine & ridge silhouette at horizon with gentle pointer parallax */}
      <svg
        viewBox="0 0 1200 220"
        preserveAspectRatio="none"
        className="absolute bottom-0 inset-x-0 w-[108%] -left-[4%] h-40 sm:h-52 text-[#172019] transition-transform duration-700 ease-out motion-reduce:transition-none"
        style={{
          transform: reducedMotion ? 'translateX(0px)' : `translateX(${pointerOffset}px)`,
        }}
        fill="currentColor"
      >
        <path d="M0 220V145l32-28 24 22 36-46 34 40 28-24 44 38 30-56 38 48 26-28 42 42 36-50 32 36 45-64 40 58 28-24 46 36 32-44 40 42 38-54 34 46 42-34 38 38 34-62 46 58 32-30 40 34 38-48 42 42 34-52 46 52 28-24 44 38V220H0Z" />
      </svg>

      {enabled && (
        <>
          {/* 1. Soft Low-Contrast Moss Mist Bands */}
          <div
            className={`absolute inset-x-[-15%] top-[22%] h-36 bg-gradient-to-r from-transparent via-[#6b8f4e]/10 to-transparent ${
              reducedMotion ? 'opacity-25' : 'forest-mist-drift'
            }`}
          />
          <div
            className={`absolute inset-x-[-20%] bottom-[16%] h-44 bg-gradient-to-r from-transparent via-[#8aa66b]/8 to-transparent ${
              reducedMotion ? 'opacity-20' : 'forest-mist-drift-reverse'
            }`}
          />

          {/* 2. Breathing-responsive botanical leaves framing upper corners subtly */}
          <div
            className={`hidden sm:block fixed top-20 left-4 text-[#6b8f4e]/20 transition-transform duration-[2500ms] ease-in-out motion-reduce:transition-none ${
              breathOpen ? 'scale-110 -rotate-6' : 'scale-95 rotate-3'
            }`}
          >
            <svg viewBox="0 0 64 96" className="w-16 h-24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M32 8C16 26 12 48 16 70c2 10 8 16 16 18 8-2 14-8 16-18 4-22 0-44-16-62Z" />
              <path d="M32 16v68" />
            </svg>
          </div>
          <div
            className={`hidden sm:block fixed top-20 right-4 text-[#8aa66b]/20 transition-transform duration-[2500ms] ease-in-out motion-reduce:transition-none ${
              breathOpen ? 'scale-110 rotate-6' : 'scale-95 -rotate-3'
            }`}
          >
            <svg viewBox="0 0 64 96" className="w-16 h-24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M32 8C16 26 12 48 16 70c2 10 8 16 16 18 8-2 14-8 16-18 4-22 0-44-16-62Z" />
              <path d="M32 16v68" />
            </svg>
          </div>

          {/* 3. Slow-falling Muted Botanical Leaves */}
          {FALLING_LEAVES.map((leaf) => (
            <div
              key={leaf.id}
              className={`absolute ${reducedMotion ? '' : '-top-10 forest-leaf-drift'}`}
              style={
                {
                  left: leaf.left,
                  width: `${leaf.size}px`,
                  height: `${leaf.size}px`,
                  opacity: leaf.opacity,
                  color: leaf.color,
                  top: reducedMotion ? `${(leaf.id * 16) % 68 + 12}%` : undefined,
                  '--leaf-sway': leaf.sway,
                  animationDuration: leaf.duration,
                  animationDelay: leaf.delay,
                } as React.CSSProperties
              }
            >
              <svg viewBox="0 0 24 24" className="w-full h-full" fill="currentColor">
                <path d="M12 3C7.5 6.8 6 10.6 6 14a6 6 0 0 0 12 0c0-3.4-1.5-7.2-6-11Z" />
                <path d="M12 7v11" stroke="#1f2a22" strokeOpacity="0.45" strokeWidth="1.2" />
              </svg>
            </div>
          ))}

          {/* 4. Subtle Drifting Pollen Specks */}
          {POLLEN_SPECKS.map((speck) => (
            <span
              key={speck.id}
              className={`absolute rounded-full bg-[#efe8d6]/45 ${
                reducedMotion ? 'opacity-20' : 'forest-pollen-float'
              }`}
              style={{
                left: speck.left,
                top: speck.top,
                width: `${speck.size}px`,
                height: `${speck.size}px`,
                animationDuration: speck.duration,
                animationDelay: speck.delay,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
