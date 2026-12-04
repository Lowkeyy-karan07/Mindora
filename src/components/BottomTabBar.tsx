'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Mobile bottom tab bar (Check-in, Plan, Dashboard) with WCAG AA contrast on forest glass.
 */
export function BottomTabBar() {
  const pathname = usePathname();

  const isDashboard = pathname?.startsWith('/dashboard');
  const isPlaybook = pathname?.startsWith('/playbook');
  const isActivity = pathname?.startsWith('/activity');
  const isHome = !isDashboard && !isPlaybook && !isActivity;

  const tabs = [
    {
      label: 'Check-in',
      href: '/',
      active: isHome,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3c4 4.5 6 8 6 11a6 6 0 1 1-12 0c0-3 2-6.5 6-11z" />
        </svg>
      ),
    },
    {
      label: 'Plan',
      href: '/?view=plan',
      active: isActivity,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 12h6M9 16h4" />
        </svg>
      ),
    },
    {
      label: 'Playbook',
      href: '/playbook',
      active: isPlaybook,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V6.5A2.5 2.5 0 0 1 6.5 4H20v17H6.5a2.5 2.5 0 0 1-2.5-1.5Z" />
        </svg>
      ),
    },
    {
      label: 'Dashboard',
      href: '/dashboard',
      active: isDashboard,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M7 16V9m5 7V5m5 11v-4" />
        </svg>
      ),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="sm:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-3 pt-1.5 pointer-events-none"
    >
      <div className="max-w-md mx-auto rounded-[24px] bg-[#071f19]/90 backdrop-blur-xl border border-white/15 shadow-2xl px-2 py-1.5 grid grid-cols-4 gap-1 pointer-events-auto">
        {tabs.map((tab) => (
          <Link
            key={tab.label}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-2xl text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] motion-reduce:transition-none ${
              tab.active
                ? 'bg-white/12 text-[#a3e635]'
                : 'text-[#a7c4b8] hover:text-[#ecfdf5] hover:bg-white/[0.06]'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
