"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import VoiceEmergency from "@/components/emergency/VoiceEmergency";

const LiveHospitalsMap = dynamic(() => import("@/components/map/LiveHospitalsMap"), {
  ssr: false,
  loading: () => <div className="h-[340px] rounded-xl bg-slate-900 animate-pulse" />,
});

export default function Home() {
  return (
    <div className="grid gap-8 max-w-3xl mx-auto">
      <div className="text-center">
        <h1 className="text-3xl sm:text-4xl font-extrabold">
          🚑 <span className="text-red-500">Voice SOS</span> — Automated AI Ambulance Dispatch
        </h1>
        <p className="text-slate-400 mt-2">
          Tap the mic and speak in any language. The AI assesses the emergency, finds the
          right hospital with open beds, and dispatches the closest ambulance — automatically.
        </p>
      </div>
      <VoiceEmergency />
      <LiveHospitalsMap />
      <p className="text-center text-sm text-slate-500">
        Prefer typing? <Link href="/emergency" className="text-red-400 underline">Use the form instead</Link>.
      </p>
    </div>
  );
}
