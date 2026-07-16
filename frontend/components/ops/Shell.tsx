"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import NotificationCenter from "@/components/ops/NotificationCenter";

const NAV = [
  { href: "/dashboard", icon: "dashboard", label: "Dashboard" },
  { href: "/dispatch", icon: "assignment", label: "Emergency Intake" },
  { href: "/", icon: "mic", label: "Voice SOS" },
];

export default function Shell({ children, title }: { children: React.ReactNode; title?: string }) {
  const pathname = usePathname();
  return (
    <div className="min-h-screen bg-base">
      <aside className="h-screen w-64 fixed left-0 top-0 bg-surface/80 backdrop-blur-xl border-r border-white/10 shadow-xl flex-col py-6 z-50 hidden lg:flex">
        <div className="px-6 mb-8">
          <h1 className="font-display text-headline-md font-bold tracking-tight flex items-baseline gap-1.5">
            <span className="text-on-surface">Jeevan</span><span className="text-primary -ml-1.5">Setu</span>
            <span className="num text-[10px] font-semibold text-on-primary-container bg-primary-container rounded px-1.5 py-0.5 tracking-widest self-center">112</span>
          </h1>
          <p className="text-on-surface-variant text-[10px] tracking-[0.22em] uppercase mt-1 font-semibold">
            Bridge of Life · Ops Centre
          </p>
        </div>
        <nav className="flex-1 space-y-1">
          {NAV.map((n) => {
            const active = pathname === n.href;
            return (
              <Link
                key={n.href}
                href={n.href}
                className={
                  active
                    ? "flex items-center gap-3 px-6 py-3 text-primary font-bold border-r-4 border-primary bg-primary/10"
                    : "flex items-center gap-3 px-6 py-3 text-on-surface-variant hover:text-on-surface hover:bg-white/5 transition-colors"
                }
              >
                <span className="material-symbols-outlined">{n.icon}</span>
                <span>{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="px-6 mb-2">
          <Link
            href="/dispatch"
            className="w-full bg-primary-container text-on-primary-container py-3 rounded-lg font-bold active:scale-95 duration-150 shadow-lg flex items-center justify-center gap-2 emergency-glow"
          >
            <span className="material-symbols-outlined">send</span>
            Dispatch Unit
          </Link>
        </div>
        <p className="px-6 pt-3 text-[10px] text-on-surface-variant/50 uppercase tracking-widest border-t border-white/5">
          Hackathon demo build
        </p>
      </aside>

      <header className="fixed top-0 right-0 w-full lg:w-[calc(100%-16rem)] h-16 bg-surface/60 backdrop-blur-lg border-b border-white/10 flex items-center justify-between px-4 z-40">
        <div className="flex items-center gap-6">
          <span className="lg:hidden font-display text-headline-md font-bold tracking-tight"><span className="text-on-surface">Jeevan</span><span className="text-primary">Setu</span></span>
          <span className="hidden lg:block text-label-md uppercase text-primary border-b-2 border-primary pb-1 font-bold">
            {title ?? "Active Alerts"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/hospital"
            className={`px-4 py-1.5 font-bold rounded-full text-body-sm transition-all flex items-center gap-2 border ${pathname === "/hospital" ? "bg-secondary-container text-on-secondary-container border-transparent" : "border-secondary/40 text-secondary hover:bg-secondary/10"}`}
          >
            <span className="material-symbols-outlined text-[18px]">local_hospital</span>
            Hospital Command
          </Link>
          <Link
            href="/"
            className="px-4 py-1.5 bg-primary-container text-on-primary-container font-bold rounded-full text-body-sm hover:brightness-110 transition-all flex items-center gap-2"
          >
            <span className="material-symbols-outlined text-[18px] mso-fill">call</span>
            Emergency Call
          </Link>
          <NotificationCenter />
          <span className="material-symbols-outlined text-on-surface-variant hover:text-primary cursor-pointer hidden sm:block">
            hub
          </span>
          <Link href="/profile" aria-label="Medical profile" className="material-symbols-outlined text-on-surface-variant hover:text-primary">
            account_circle
          </Link>
        </div>
      </header>

      <nav className="lg:hidden fixed bottom-0 w-full z-50 bg-surface-container-low/80 backdrop-blur-lg border-t border-white/10 flex justify-around items-center h-16">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={`flex flex-col items-center text-[10px] gap-0.5 ${pathname === n.href ? "text-primary font-bold" : "text-on-surface-variant"}`}
          >
            <span className="material-symbols-outlined">{n.icon}</span>
            {n.label}
          </Link>
        ))}
      </nav>

      <main className="lg:ml-64 pt-16 pb-20 lg:pb-6 px-4 min-h-screen">{children}</main>
    </div>
  );
}
