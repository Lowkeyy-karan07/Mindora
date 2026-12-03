'use client';

import React, { useEffect, useState } from 'react';

const AMBIENCE_EVENT = 'mindora-forest-ambience';
const AMBIENCE_STORAGE_KEY = 'mindora_forest_ambience';

interface DriftingLeaf {
  id: number;
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  sway: string;
}

interface Firefly {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: string;
  delay: string;
}

const DRIFTING_LEAVES: DriftingLeaf[] = [
  { id: 1, left: '8%', size: 22, duration: '18s', delay: '0s', opacity: 0.24, sway: '24px' },
  { id: 2, left: '24%', size: 16, duration: '23s', delay: '-6s', opacity: 0.18, sway: '-20px' },
  { id: 3, left: '42%', size: 26, duration: '21s', delay: '-11s', opacity: 0.22, sway: '28px' },
  { id: 4, left: '61%', size: 18, duration: '19s', delay: '-4s', opacity: 0.2, sway: '-26px' },
  { id: 5, left: '78%', size: 24, duration: '25s', delay: '-14s', opacity: 0.23, sway: '18px' },
  { id: 6, left: '91%', size: 15, duration: '17s', delay: '-9s', opacity: 0.18, sway: '-16px' },
];

const FIREFLIES: Firefly[] = [
  { id: 1, left: '14%', top: '26%', size: 5, duration: '7s', delay: '0s' },
  { id: 2, left: '34%', top: '62%', size: 4, duration: '9s', delay: '-2.5s' },
  { id: 3, left: '52%', top: '38%', size: 6, duration: '8s', delay: '-4s' },
  { id: 4, left: '72%', top: '54%', size: 4, duration: '10s', delay: '-1.5s' },
  { id: 5, left: '84%', top: '28%', size: 5, duration: '7.5s', delay: '-5s' },
  { id: 6, left: '22%', top: '78%', size: 5, duration: '11s', delay: '-3s' },
  { id: 7, left: '66%', top: '80%', size: 4, duration: '8.5s', delay: '-6s' },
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
    setEnabled(getInitialAmbienceState());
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
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] cursor-pointer ${
        enabled
          ? 'bg-white/12 border-[#6ee7b7]/45 text-[#ecfdf5]'
          : 'bg-white/[0.05] border-white/15 text-[#a7c4b8] hover:text-[#ecfdf5]'
      }`}
    >
      <span
        aria-hidden="true"
        className={`w-2 h-2 rounded-full transition-colors ${
          enabled ? 'bg-[#a3e635] shadow-[0_0_8px_#a3e635]' : 'bg-[#a7c4b8]/50'
        }`}
      />
      <span>Ambience</span>
    </button>
  );
}

export function ForestAmbienceBackground() {
  const [enabled, setEnabled] = useState<boolean>(true);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(false);
  const [pointer, setPointer] = useState<{ x: number; y: number }>({ x: 52, y: 18 });

  useEffect(() => {
    setEnabled(getInitialAmbienceState());

    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarseMq = window.matchMedia('(pointer: coarse)');

    const syncPrefs = () => {
      setReducedMotion(motionMq.matches);
      setIsTouchDevice(coarseMq.matches);
    };
    syncPrefs();

    motionMq.addEventListener('change', syncPrefs);
    coarseMq.addEventListener('change', syncPrefs);

    const onToggle = (e: Event) => {
      setEnabled(Boolean((e as CustomEvent<boolean>).detail));
    };
    window.addEventListener(AMBIENCE_EVENT, onToggle);

    return () => {
      motionMq.removeEventListener('change', syncPrefs);
      coarseMq.removeEventListener('change', syncPrefs);
      window.removeEventListener(AMBIENCE_EVENT, onToggle);
    };
  }, []);

  useEffect(() => {
    if (!enabled || reducedMotion || isTouchDevice) return;

    const handlePointerMove = (e: PointerEvent) => {
      const px = Math.max(8, Math.min(92, (e.clientX / Math.max(window.innerWidth, 1)) * 100));
      const py = Math.max(4, Math.min(55, (e.clientY / Math.max(window.innerHeight, 1)) * 60));
      setPointer({ x: px, y: py });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [enabled, reducedMotion, isTouchDevice]);

  return (
    <div
      aria-hidden="true"
      data-ambience={enabled ? 'on' : 'off'}
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none"
    >
      {/* Keep Forest Glass signature soft canopy glow */}
      <div className="absolute -top-28 -left-24 w-80 h-80 rounded-full bg-[#6ee7b7]/10 blur-3xl" />
      <div className="absolute top-1/3 -right-24 w-96 h-96 rounded-full bg-[#a3e635]/10 blur-3xl" />

      {enabled && (
        <>
          {/* 1. Soft Canopy Light-Ray (follows pointer on desktop, auto-sways on touch, static on reduced motion) */}
          <div
            className={`absolute -top-32 -bottom-24 w-[65vw] min-w-[280px] max-w-[640px] blur-2xl ${
              reducedMotion
                ? ''
                : isTouchDevice
                ? 'forest-ray-sway'
                : 'transition-[left,transform] duration-500 ease-out'
            }`}
            style={{
              left: isTouchDevice || reducedMotion ? '22%' : `calc(${pointer.x}% - 30vw)`,
              transform: reducedMotion
                ? 'rotate(-16deg)'
                : isTouchDevice
                ? undefined
                : `rotate(${-20 + (pointer.x - 50) * 0.14}deg) translateY(${pointer.y * 0.35}px)`,
              background:
                'linear-gradient(180deg, rgba(163, 230, 53, 0.16) 0%, rgba(110, 231, 183, 0.08) 48%, rgba(19, 78, 58, 0) 100%)',
            }}
          />

          {/* 2. Slow-drifting Mist Layers */}
          <div
            className={`absolute inset-x-[-20%] top-[18%] h-44 rounded-full bg-gradient-to-r from-transparent via-[#6ee7b7]/10 to-transparent blur-3xl ${
              reducedMotion ? '' : 'forest-mist-drift'
            }`}
          />
          <div
            className={`absolute inset-x-[-25%] bottom-[12%] h-52 rounded-full bg-gradient-to-r from-transparent via-[#a3e635]/8 to-transparent blur-3xl ${
              reducedMotion ? '' : 'forest-mist-drift-reverse'
            }`}
          />

          {/* 3. Drifting Leaves Particle Layer */}
          {DRIFTING_LEAVES.map((leaf) => (
            <div
              key={leaf.id}
              className={`absolute ${reducedMotion ? 'top-[22%]' : '-top-10 forest-leaf-drift'}`}
              style={
                {
                  left: leaf.left,
                  width: `${leaf.size}px`,
                  height: `${leaf.size}px`,
                  opacity: leaf.opacity,
                  top: reducedMotion ? `${(leaf.id * 13) % 72 + 10}%` : undefined,
                  '--leaf-sway': leaf.sway,
                  animationDuration: leaf.duration,
                  animationDelay: leaf.delay,
                } as React.CSSProperties
              }
            >
              <svg viewBox="0 0 24 24" className="w-full h-full text-[#a3e635]" fill="currentColor">
                <path d="M12 2C7.5 6.2 5.5 10.2 5.5 14a6.5 6.5 0 0 0 13 0c0-3.8-2-7.8-6.5-12Z" />
                <path d="M12 7v11" stroke="#ecfdf5" strokeOpacity="0.45" strokeWidth="1.2" />
              </svg>
            </div>
          ))}

          {/* 4. Gentle Firefly Particle Layer */}
          {FIREFLIES.map((fly) => (
            <span
              key={fly.id}
              className={`absolute rounded-full bg-[#d9f99d] ${
                reducedMotion ? 'opacity-40' : 'forest-firefly-float'
              }`}
              style={{
                left: fly.left,
                top: fly.top,
                width: `${fly.size}px`,
                height: `${fly.size}px`,
                boxShadow: '0 0 10px 2px rgba(163, 230, 53, 0.55)',
                animationDuration: fly.duration,
                animationDelay: fly.delay,
              }}
            />
          ))}
        </>
      )}
    </div>
  );
}
