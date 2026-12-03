import type { Metadata } from 'next';
import { DM_Sans } from 'next/font/google';
import Link from 'next/link';
import { DuskBackdrop } from '@/components/DuskBackdrop';
import { DuskBottomNav } from '@/components/DuskBottomNav';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-dm-sans',
});

export const metadata: Metadata = {
  title: 'Mindora — Dusk Landscape Wellbeing Support',
  description: 'A calm evening space for brief check-ins, grounding practices, and gentle support.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={dmSans.variable}>
      <body className="antialiased min-h-screen flex flex-col text-[#f5f3ff] selection:bg-[#f472b6]/30 selection:text-[#f5f3ff]">
        <DuskBackdrop />

        {/* Dusk Top Bar */}
        <header className="relative z-30 bg-[#1e1b4b]/75 backdrop-blur-xl border-b border-white/15">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-[#f5f3ff] font-bold text-lg tracking-tight hover:opacity-90 transition-opacity rounded-xl px-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6]"
            >
              <span className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#6366f1] via-[#f472b6] to-[#fb923c] flex items-center justify-center shadow-md shadow-pink-500/25">
                <svg className="w-4 h-4 text-[#1e1b4b]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12.5 3.5a7.5 7.5 0 1 0 8 9.9 6 6 0 0 1-8-9.9Z" />
                  <path d="M3 19.5h18l-5.5-5.5-3.2 3-2.8-2.4L3 19.5Z" opacity="0.88" />
                </svg>
              </span>
              <span>Mindora</span>
            </Link>

            <nav className="flex items-center gap-2 text-sm font-medium" aria-label="Header navigation">
              <Link
                href="/"
                className="px-3 py-1.5 rounded-full text-[#f5f3ff]/90 hover:text-[#f5f3ff] hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6]"
              >
                Check In
              </Link>
              <Link
                href="/dashboard"
                className="px-3 py-1.5 rounded-full text-[#f5f3ff]/90 hover:text-[#f5f3ff] hover:bg-white/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f472b6]"
              >
                Dashboard
              </Link>
            </nav>
          </div>
        </header>

        {/* Main Mobile-First Column Scaling Cleanly to Desktop */}
        <main className="relative z-10 flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-5 sm:py-8 flex flex-col">
          {children}
        </main>

        {/* Mandatory Subtle Non-Clinical Footer Disclaimer */}
        <footer className="relative z-10 border-t border-white/15 bg-[#191540]/75 backdrop-blur-md pt-5 pb-24 sm:pb-24 text-center">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-xs text-[#c4b5fd] leading-relaxed">
            Mindora is for everyday wellbeing support. It isn&apos;t a therapist, medical service, or emergency service.
          </div>
        </footer>

        <DuskBottomNav />
      </body>
    </html>
  );
}
