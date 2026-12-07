'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Mobile bottom tab bar in solid matte spruce with clay underline active indicator.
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
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 4c-4 4-6 7.5-6 10.5a6 6 0 1 0 12 0C18 11.5 16 8 12 4z" />
        </svg>
      ),
    },
    {
      label: 'Plan',
      href: '/?view=plan',
      active: isActivity,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M8 12h8M8 16h5" />
        </svg>
      ),
    },
    {
      label: 'Playbook',
      href: '/playbook',
      active: isPlaybook,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V6.5A2.5 2.5 0 0 1 6.5 4H20v17H6.5a2.5 2.5 0 0 1-2.5-1.5Z" />
        </svg>
      ),
    },
    {
      label: 'Dashboard',
      href: '/dashboard',
      active: isDashboard,
      icon: (
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 19h16M7 16V9m5 7V5m5 11v-4" />
        </svg>
      ),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1f2a22] border-t border-[rgba(239,232,214,0.18)]"
    >
      <div className="max-w-md mx-auto px-2 py-1.5 grid grid-cols-4 gap-1">
        {tabs.map((tab) => (
          <Link
            key={tab.label}
            href={tab.href}
            aria-current={tab.active ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-0.5 py-2 rounded-[6px] text-[11px] font-semibold border-b-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] ${
              tab.active
                ? 'text-[#efe8d6] border-[#b5653a] bg-[#2a3a2f]'
                : 'text-[#b9bfa9] border-transparent hover:text-[#efe8d6]'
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
