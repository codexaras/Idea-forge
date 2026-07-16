import Link from "next/link";
import EmergencyForm from "@/components/emergency/EmergencyForm";

export default function EmergencyPage() {
  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-1">Report a Medical Emergency</h1>
      <p className="text-sm text-slate-400 mb-6">
        The AI dispatcher will assess severity, match a hospital and send the closest ambulance automatically.
      </p>
      <div className="mb-4 rounded-lg border border-red-900 bg-red-950/50 px-4 py-3 text-sm">
        🎤 Patient can&apos;t type? <Link href="/voice" className="text-red-400 font-semibold underline">Use Voice SOS</Link> — speak in any language.
      </div>
      <EmergencyForm />
    </div>
  );
}
