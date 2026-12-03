'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

export const DUSK_PLAN_STATE_EVENT = 'mindora-dusk-plan-state';
export const DUSK_RESET_CHECKIN_EVENT = 'mindora-dusk-reset-checkin';
export const DUSK_OPEN_PLAN_EVENT = 'mindora-dusk-open-plan';

export function emitDuskPlanActive(active: boolean) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DUSK_PLAN_STATE_EVENT, { detail: active }));
  }
}

export function DuskBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [isPlanView, setIsPlanView] = useState(false);

  useEffect(() => {
    const syncFromLocation = () => {
      if (pathname === '/dashboard') {
        setIsPlanView(false);
        return;
      }
      if (pathname.startsWith('/activity')) {
        setIsPlanView(true);
        return;
      }
      if (pathname === '/' && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('view') === 'plan') {
          setIsPlanView(true);
        }
      }
    };

    syncFromLocation();

    const onPlanEvent = (e: Event) => {
      setIsPlanView(Boolean((e as CustomEvent<boolean>).detail));
    };

    window.addEventListener(DUSK_PLAN_STATE_EVENT, onPlanEvent);
    return () => window.removeEventListener(DUSK_PLAN_STATE_EVENT, onPlanEvent);
  }, [pathname]);

  const activeIndex =
    pathname === '/dashboard' ? 2 : isPlanView || pathname.startsWith('/activity') ? 1 : 0;

  const handleCheckinClick = (e: React.MouseEvent) => {
    if (pathname === '/') {
      e.preventDefault();
      setIsPlanView(false);
      window.dispatchEvent(new CustomEvent(DUSK_RESET_CHECKIN_EVENT));
    }
  };

  const handlePlanClick = (e: React.MouseEvent) => {
    if (pathname === '/') {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent(DUSK_OPEN_PLAN_EVENT));
      return;
    }
    e.preventDefault();
    router.push('/?view=plan');
  };

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed bottom-3 inset-x-3 z-40 sm:max-w-md sm:mx-auto"
    >
      <div className="relative rounded-full bg-indigo-950/85 backdrop-blur-xl border border-white/20 p-1.5 shadow-2xl shadow-indigo-950/80">
        {/* Sliding active-tab pill */}
        <div
          aria-hidden="true"
          className="absolute top-1.5 bottom-1.5 left-1.5 w-[calc((100%-12px)/3)] rounded-full bg-gradient-to-r from-[#f472b6] to-[#fb923c] shadow-md shadow-pink-500/30 transition-transform duration-300 ease-out motion-reduce:transition-none"
          style={{
            transform: `translateX(${activeIndex * 100}%)`,
          }}
        />

        <div className="relative z-10 grid grid-cols-3 text-xs font-semibold">
          <Link
            href="/"
            onClick={handleCheckinClick}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] ${
              activeIndex === 0
                ? 'text-[#1e1b4b] font-bold'
                : 'text-[#f5f3ff]/85 hover:text-[#f5f3ff]'
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
            <span>Check-in</span>
          </Link>

          <Link
            href="/?view=plan"
            onClick={handlePlanClick}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] ${
              activeIndex === 1
                ? 'text-[#1e1b4b] font-bold'
                : 'text-[#f5f3ff]/85 hover:text-[#f5f3ff]'
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="m3 17 6-6 4 4 8-8" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 7h4v4" />
            </svg>
            <span>Plan</span>
          </Link>

          <Link
            href="/dashboard"
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 py-2 px-2 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6] ${
              activeIndex === 2
                ? 'text-[#1e1b4b] font-bold'
                : 'text-[#f5f3ff]/85 hover:text-[#f5f3ff]'
            }`}
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
              <circle cx="6" cy="17" r="2" />
              <circle cx="12" cy="11" r="2" />
              <circle cx="18" cy="7" r="2" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 15.5 10.5 12.5M13.6 10l2.8-2" />
            </svg>
            <span>Dashboard</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}
