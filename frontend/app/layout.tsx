import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "AAIPS1 — AI Ambulance Dispatch",
  description: "Automated medical emergency response and ambulance dispatch (hackathon demo)",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-[1000]">
          <div className="mx-auto max-w-6xl flex items-center gap-6 px-4 py-3">
            <Link href="/" className="font-bold text-red-500 text-lg">🚑 AAIPS1</Link>
            <Link href="/" className="text-sm font-semibold text-red-400 hover:text-red-300">🎤 Voice SOS</Link>
            <Link href="/dashboard" className="text-sm hover:text-red-400">Dashboard</Link>
            <span className="ml-auto text-xs text-slate-500 hidden sm:block">
              Hackathon triage demo — not a certified medical device
            </span>
          </div>
        </nav>
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
