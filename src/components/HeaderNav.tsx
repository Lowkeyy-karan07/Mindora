'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function HeaderNav() {
  const pathname = usePathname();
  const isDashboard = pathname?.startsWith('/dashboard');
  const isPlaybook = pathname?.startsWith('/playbook');
  const isActivity = pathname?.startsWith('/activity');
  const isCheckIn = !isDashboard && !isPlaybook && !isActivity;

  const links = [
    { href: '/', label: 'Check In', active: isCheckIn },
    { href: '/?view=plan', label: 'Plan', active: isActivity },
    { href: '/playbook', label: 'Playbook', active: isPlaybook },
    { href: '/dashboard', label: 'Dashboard', active: isDashboard },
  ];

  return (
    <nav aria-label="Primary navigation" className="hidden sm:flex items-center gap-4">
      {links.map((item) => (
        <Link
          key={item.label}
          href={item.href}
          aria-current={item.active ? 'page' : undefined}
          className={`py-1.5 text-sm font-semibold transition-colors border-b-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-xs ${
            item.active
              ? 'text-[#efe8d6] border-[#b5653a]'
              : 'text-[#b9bfa9] border-transparent hover:text-[#efe8d6] hover:border-[#b9bfa9]/40'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
