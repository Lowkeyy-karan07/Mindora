import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import Link from 'next/link';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-manrope',
});

export const metadata: Metadata = {
  title: 'Mindora — Night Sky Calm Wellbeing',
  description: 'A gentle, low-glare night space for brief check-ins and restful practices.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={manrope.variable}>
      <body className="antialiased min-h-screen flex flex-col text-[#e8ecff] relative selection:bg-[#7aa2ff]/30 selection:text-[#e8ecff]">
        {/* Subtle low-glare CSS dot starfield backdrop */}
        <div
          aria-hidden="true"
          className="fixed inset-0 -z-10 night-starfield opacity-70 pointer-events-none"
        />

        {/* Quiet Night Header */}
        <header className="relative z-20 border-b border-[#2a3560]/80 bg-[#0b1020]/85 backdrop-blur-md">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-[#e8ecff] font-bold text-lg tracking-tight hover:opacity-90 transition-opacity rounded-lg px-1 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff]"
            >
              <span
                aria-hidden="true"
                className="w-7 h-7 rounded-full bg-[#151c36] border border-[#2a3560] flex items-center justify-center"
              >
                <span className="w-3.5 h-3.5 rounded-full bg-[#fde68a] shadow-[0_0_10px_rgba(253,230,138,0.65)]" />
              </span>
              <span>Mindora</span>
            </Link>

            <nav className="flex items-center gap-2 sm:gap-3 text-sm font-medium" aria-label="Primary navigation">
              <Link
                href="/"
                className="px-3 py-1.5 rounded-full text-[#9aa6d1] hover:text-[#e8ecff] hover:bg-[#151c36] border border-transparent hover:border-[#2a3560] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff]"
              >
                Check In
              </Link>
              <Link
                href="/dashboard"
                className="px-3 py-1.5 rounded-full text-[#9aa6d1] hover:text-[#e8ecff] hover:bg-[#151c36] border border-transparent hover:border-[#2a3560] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7aa2ff]"
              >
                Dashboard
              </Link>
            </nav>
          </div>
        </header>

        {/* Main Mobile-First Centered Column */}
        <main className="relative z-10 flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col">
          {children}
        </main>

        {/* Mandatory Subtle Non-Clinical Footer Disclaimer */}
        <footer className="relative z-10 border-t border-[#2a3560]/80 bg-[#0b1020]/90 py-5 text-center">
          <div className="max-w-2xl mx-auto px-4 sm:px-6 text-xs text-[#9aa6d1] leading-relaxed">
            Mindora is for everyday wellbeing support. It isn&apos;t a therapist, medical service, or emergency service.
          </div>
        </footer>
      </body>
    </html>
  );
}
