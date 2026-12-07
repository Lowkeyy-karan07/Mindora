import type { Metadata } from 'next';
import Link from 'next/link';
import { Lora, Source_Sans_3 } from 'next/font/google';
import { BottomTabBar } from '@/components/BottomTabBar';
import { HeaderNav } from '@/components/HeaderNav';
import { MindoraLeafMark } from '@/components/BotanicalMarks';
import {
  ForestAmbienceBackground,
  ForestAmbienceToggle,
} from '@/components/ForestAmbienceBackground';
import './globals.css';

const lora = Lora({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-serif-earthy',
  display: 'swap',
});

const sourceSans = Source_Sans_3({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans-earthy',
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
    <html lang="en" className={`${lora.variable} ${sourceSans.variable} h-full`}>
      <body className="min-h-full flex flex-col bg-[#1f2a22] text-[#efe8d6] antialiased selection:bg-[#b5653a]/35 selection:text-[#efe8d6] relative overflow-x-hidden">
        {/* Handcrafted Forest Earthy Ambient Background Layer */}
        <ForestAmbienceBackground />

        {/* Solid Dark Spruce Header */}
        <header className="sticky top-0 z-40 bg-[#1f2a22] border-b border-[rgba(239,232,214,0.14)]">
          <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
            <Link
              href="/"
              className="flex items-center gap-2 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a227] rounded-md px-1 py-0.5"
            >
              <MindoraLeafMark className="w-6 h-6 text-[#8aa66b] group-hover:text-[#b5653a] transition-colors" />
              <span className="font-display font-bold text-xl tracking-tight text-[#efe8d6]">
                Mindora
              </span>
            </Link>

            <div className="flex items-center gap-3 sm:gap-5">
              <ForestAmbienceToggle />
              <HeaderNav />
            </div>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 max-w-3xl w-full mx-auto px-4 pt-6 pb-24 sm:py-9 flex flex-col mindora-page-enter">
          {children}
        </main>

        {/* Global Mandatory Footer */}
        <footer className="mt-auto border-t border-[rgba(239,232,214,0.14)] bg-[#1f2a22] pt-6 pb-24 sm:pb-6 text-left sm:text-center text-xs text-[#b9bfa9]">
          <div className="max-w-3xl mx-auto px-4 space-y-1.5">
            <p className="font-semibold text-[#efe8d6]">
              Mindora is for everyday wellbeing support. It isn&apos;t a therapist, medical service, or emergency service.
            </p>
            <p className="text-[#b9bfa9]">
              If you or someone you know is in immediate danger or emotional crisis, please contact your local emergency or crisis line.
            </p>
          </div>
        </footer>

        <BottomTabBar />
      </body>
    </html>
  );
}
