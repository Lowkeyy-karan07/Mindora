import type { Metadata } from 'next';
import Link from 'next/link';
import { Nunito } from 'next/font/google';
import { BottomTabBar } from '@/components/BottomTabBar';
import {
  ForestAmbienceBackground,
  ForestAmbienceToggle,
} from '@/components/ForestAmbienceBackground';
import './globals.css';

const nunito = Nunito({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-nunito',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Mindora — Discover What Works For You',
  description:
    'A personalized mental wellbeing companion: Prepare before stressful moments, support during them, and learn what works afterward.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${nunito.variable} h-full`}>
      <body className="min-h-full flex flex-col text-[#ecfdf5] antialiased selection:bg-[#a3e635]/30 selection:text-[#ecfdf5] relative overflow-x-hidden">
        {/* Interactive Forest Glass Background Layer */}
        <ForestAmbienceBackground />

        {/* Navigation Header */}
        <header className="sticky top-0 z-40 bg-[#0b2a22]/75 backdrop-blur-xl border-b border-white/15">
          <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635] rounded-xl p-1"
            >
              {/* Original layered-leaf emblem for Mindora */}
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#134e3a] to-[#6ee7b7]/40 border border-[#6ee7b7]/40 flex items-center justify-center text-[#a3e635] shadow-md group-hover:scale-105 transition-transform duration-200 motion-reduce:transform-none">
                <svg
                  className="w-5 h-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3C7 7 5 11 5 14.5a7 7 0 0 0 14 0C19 11 17 7 12 3z" />
                  <path d="M12 9v10" stroke="#6ee7b7" />
                  <path d="M12 14l3-2.5" stroke="#6ee7b7" />
                </svg>
              </div>
              <span className="font-extrabold text-lg tracking-tight text-[#ecfdf5] group-hover:text-[#6ee7b7] transition-colors">
                Mindora
              </span>
            </Link>

            <div className="flex items-center gap-2 sm:gap-3">
              <ForestAmbienceToggle />

              <nav aria-label="Primary navigation" className="hidden sm:flex items-center gap-2">
              <Link
                href="/"
                className="px-3.5 py-1.5 text-sm font-semibold text-[#a7c4b8] hover:text-[#ecfdf5] hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
              >
                Check In
              </Link>
              <Link
                href="/?view=plan"
                className="px-3.5 py-1.5 text-sm font-semibold text-[#a7c4b8] hover:text-[#ecfdf5] hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
              >
                Plan
              </Link>
              <Link
                href="/playbook"
                className="px-3.5 py-1.5 text-sm font-semibold text-[#a7c4b8] hover:text-[#ecfdf5] hover:bg-white/10 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
              >
                Playbook
              </Link>
              <Link
                href="/dashboard"
                className="px-4 py-1.5 text-sm font-semibold text-[#0b2a22] bg-[#6ee7b7] hover:bg-[#a3e635] rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3e635]"
              >
                Dashboard
              </Link>
            </nav>
            </div>
          </div>
        </header>

        {/* Main Content Area (mobile-first centered flow with fade/slide entrance) */}
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 pt-5 pb-24 sm:py-9 flex flex-col mindora-page-enter">
          {children}
        </main>

        {/* Global Mandatory Footer */}
        <footer className="mt-auto border-t border-white/15 bg-[#071f19]/75 backdrop-blur-md pt-6 pb-24 sm:pb-6 text-center text-xs text-[#a7c4b8]">
          <div className="max-w-3xl mx-auto px-4 space-y-1.5">
            <p className="font-semibold text-[#ecfdf5]">
              Mindora is for everyday wellbeing support. It isn&apos;t a therapist, medical service, or emergency service.
            </p>
            <p className="text-[#a7c4b8]">
              If you or someone you know is in immediate danger or emotional crisis, please contact your local emergency or crisis line.
            </p>
          </div>
        </footer>

        <BottomTabBar />
      </body>
    </html>
  );
}
