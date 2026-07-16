"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import VoiceEmergency from "@/components/emergency/VoiceEmergency";

const LiveHospitalsMap = dynamic(() => import("@/components/map/LiveHospitalsMap"), {
  ssr: false,
  loading: () => <div className="h-[340px] rounded-xl glass-card animate-pulse" />,
});

const STEPS = [
  { n: "01", icon: "report_problem", cls: "bg-primary/10 border-primary/20 text-primary", title: "Report", text: "Voice or form with instant GPS lock and live transcript." },
  { n: "02", icon: "psychology", cls: "bg-secondary/10 border-secondary/20 text-secondary", title: "AI Assessment", text: "Gemini triages the incident and predicts resource needs." },
  { n: "03", icon: "local_hospital", cls: "bg-tertiary/10 border-tertiary/20 text-tertiary", title: "Hospital Select", text: "Live nearby hospitals, capability + bed matched." },
  { n: "04", icon: "ambulance", cls: "bg-primary/10 border-primary/20 text-primary", title: "Dispatch", text: "Closest unit wins — city fleet or the hospital's own ambulance." },
  { n: "05", icon: "navigation", cls: "bg-secondary/10 border-secondary/20 text-secondary", title: "Route", text: "Live-traffic ETAs for both legs of the journey." },
];

export default function Landing() {
  const [loc, setLoc] = useState<{ lat: number; lon: number } | null>(null);
  const [locSource, setLocSource] = useState<"gps" | "manual">("gps");
  const [locDenied, setLocDenied] = useState(false);

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setLoc((cur) => cur ?? { lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => setLocDenied(true),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  function pickLocation(lat: number, lon: number) {
    setLoc({ lat, lon });
    setLocSource("manual");
  }
  function resetToGps() {
    navigator.geolocation?.getCurrentPosition(
      (pos) => { setLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude }); setLocSource("gps"); },
      () => setLocDenied(true),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="min-h-screen bg-base">
      <nav className="fixed top-0 w-full h-16 bg-surface/60 backdrop-blur-lg flex items-center justify-between px-4 sm:px-8 z-50 border-b border-white/10">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-primary mso-fill">emergency</span>
          <span className="font-display text-headline-md font-bold text-primary tracking-tight">PulseDispatch<span className="text-on-surface-variant/60"> AI</span></span>
        </div>
        <div className="flex items-center gap-4">
          <Link href="/dashboard" className="text-label-md uppercase font-bold text-on-surface-variant hover:text-primary transition-all hidden sm:block">
            Live Dashboard
          </Link>
          <Link
            href="/dispatch"
            className="px-4 py-1.5 bg-primary-container text-on-primary-container font-bold rounded-full text-body-sm hover:brightness-110 transition-all"
          >
            Emergency Intake
          </Link>
          <Link href="/profile" aria-label="Medical profile" className="material-symbols-outlined text-on-surface-variant hover:text-primary" style={{ fontSize: 28 }}>
            account_circle
          </Link>
        </div>
      </nav>

      <main className="pt-16">
        <section className="relative flex flex-col items-center justify-center overflow-hidden px-4 pt-16 pb-10 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary/10 border border-secondary/20 text-secondary mb-6">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-secondary" />
            </span>
            <span className="text-label-md uppercase tracking-widest font-bold">System Online · Autonomous Dispatch</span>
          </div>
          <h1 className="font-display text-display-lg md:text-[64px] md:leading-[1.06] font-bold tracking-tight text-on-background max-w-4xl">
            AI-Powered <span className="text-primary">Emergency Response</span> System
          </h1>
          <p className="text-body-lg text-on-surface-variant max-w-2xl mx-auto mt-6">
            Seconds matter. PulseDispatch AI assesses the emergency, matches hospital resources and
            dispatches the closest ambulance — no human dispatcher required.
          </p>
          <div className="flex flex-col md:flex-row items-center justify-center gap-4 mt-10">
            <a
              href="#voice"
              className="w-full md:w-auto px-8 py-4 bg-error-container text-on-error-container rounded-xl text-headline-md font-bold emergency-glow flex items-center justify-center gap-3 hover:brightness-125 transition-all active:scale-95"
            >
              <span className="material-symbols-outlined mso-fill">mic</span>
              Voice SOS — Just Speak
            </a>
            <Link
              href="/dashboard"
              className="w-full md:w-auto px-8 py-4 glass-panel text-primary rounded-xl text-headline-md font-bold flex items-center justify-center gap-3 hover:bg-white/10 transition-all active:scale-95"
            >
              <span className="material-symbols-outlined">dashboard</span>
              View Live Dashboard
            </Link>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-14 w-full max-w-4xl">
            {[
              ["~15s", "Speak → Dispatch", "text-primary"],
              ["100%", "Autonomous Decisions", "text-secondary"],
              ["Any", "Language via Voice", "text-tertiary"],
              ["Live", "Hospitals Anywhere", "text-primary"],
            ].map(([v, l, c]) => (
              <div key={l} className="glass-card p-4 rounded-2xl text-left">
                <div className={`num font-bold text-headline-md ${c}`}>{v}</div>
                <div className="text-on-surface-variant text-label-md uppercase">{l}</div>
              </div>
            ))}
          </div>
        </section>

        <section id="voice" className="px-4 pb-16 max-w-3xl mx-auto grid gap-6">
          <VoiceEmergency coords={loc} />
          <div className="glass-panel rounded-2xl p-4">
            <div className="flex items-center justify-end gap-2 mb-2">
              {locDenied && !loc && (
                <span className="text-label-md uppercase text-tertiary font-bold">GPS blocked — tap the map to set the incident location</span>
              )}
              {locSource === "manual" && (
                <button onClick={resetToGps} className="text-label-md uppercase font-bold text-secondary border border-secondary/30 rounded-full px-3 py-1 hover:bg-secondary/10">
                  ↺ Back to my live location
                </button>
              )}
            </div>
            <LiveHospitalsMap coords={loc} source={locSource} onPick={pickLocation} />
          </div>
          <p className="text-center text-body-sm text-on-surface-variant">
            Can&apos;t use voice?{" "}
            <Link href="/dispatch" className="text-primary underline font-bold">
              Open the Emergency Intake form
            </Link>
            .
          </p>
        </section>

        <section className="py-16 bg-surface-container-low px-4">
          <div className="max-w-7xl mx-auto">
            <div className="text-center mb-12">
              <h2 className="font-display text-headline-lg font-bold text-on-surface mb-2 tracking-tight">The Pulse Workflow</h2>
              <p className="text-body-md text-on-surface-variant">
                Intelligent coordination from the first signal to the final destination.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6">
              {STEPS.map((s) => (
                <div key={s.n} className="relative group">
                  <div className="glass-card p-8 rounded-2xl flex flex-col items-center text-center space-y-4 relative z-10 h-full">
                    <div className={`w-16 h-16 rounded-full border flex items-center justify-center group-hover:scale-110 transition-transform ${s.cls}`}>
                      <span className="material-symbols-outlined" style={{ fontSize: 32 }}>{s.icon}</span>
                    </div>
                    <h3 className="text-headline-md font-bold text-on-surface">{s.title}</h3>
                    <p className="text-body-sm text-on-surface-variant">{s.text}</p>
                  </div>
                  <div className="absolute -top-4 -left-2 w-12 h-12 flex items-center justify-center font-bold text-headline-md text-white/5 select-none">{s.n}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-surface-container-lowest py-10 px-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-4">
          <div>
            <span className="font-display text-headline-md font-bold text-primary tracking-tight">PulseDispatch AI</span>
            <p className="text-on-surface-variant text-label-md uppercase mt-1">
              AAIPS1 Hackathon build · Not a certified medical device
            </p>
          </div>
          <div className="flex gap-8 text-on-surface-variant text-label-md uppercase font-bold">
            <Link href="/dashboard" className="hover:text-primary transition-colors">Dashboard</Link>
            <Link href="/dispatch" className="hover:text-primary transition-colors">Intake</Link>
            <a href="http://localhost:8000/docs" className="hover:text-primary transition-colors">API Docs</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
