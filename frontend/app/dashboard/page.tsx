"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import StatusBadge from "@/components/dashboard/StatusBadge";

interface Hospital { id: string; name: string; resources?: { generalBedsAvailable: number; icuBedsAvailable: number; ventilatorsAvailable: number; specializations: string[] } | null }
interface Ambulance { id: string; vehicleNo: string; status: string; equipment: string[] }
interface Emergency {
  id: string; patientName: string; age: number; symptoms: string;
  severity?: string | null; emergencyCategory?: string | null; status: string; createdAt: string;
  dispatch?: { ambulanceToPatientMin: number; patientToHospitalMin: number; hospital: { name: string }; ambulance: { vehicleNo: string } } | null;
}

export default function Dashboard() {
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [loaded, setLoaded] = useState(false);

  async function refresh() {
    try {
      const [e, h, a] = await Promise.all([
        fetch("/api/emergencies").then((r) => r.json()),
        fetch("/api/hospitals").then((r) => r.json()),
        fetch("/api/ambulances").then((r) => r.json()),
      ]);
      setEmergencies(e); setHospitals(h); setAmbulances(a); setLoaded(true);
    } catch { /* keep last good data */ }
  }

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, []);

  const card = "rounded-xl border border-slate-800 bg-slate-900 p-5";
  const th = "text-left text-xs text-slate-500 font-medium pb-2 pr-4";
  const td = "py-2 pr-4 text-sm border-t border-slate-800";

  if (!loaded) return <p className="text-slate-400 animate-pulse">Loading dashboard…</p>;

  return (
    <div className="grid gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Operations Dashboard</h1>
        <span className="text-xs text-slate-500">Auto-refreshes every 5s</span>
      </div>

      <div className={card}>
        <h2 className="font-semibold mb-3">🚨 Emergencies</h2>
        {emergencies.length === 0 && <p className="text-sm text-slate-500">No emergencies yet. <Link className="text-red-400 underline" href="/emergency">Report one</Link>.</p>}
        <div className="overflow-x-auto">
          {emergencies.length > 0 && (
            <table className="w-full">
              <thead><tr><th className={th}>Patient</th><th className={th}>Category</th><th className={th}>Severity</th><th className={th}>Status</th><th className={th}>Ambulance</th><th className={th}>Hospital</th><th className={th}>ETA</th><th className={th}></th></tr></thead>
              <tbody>
                {emergencies.map((e) => (
                  <tr key={e.id}>
                    <td className={td}>{e.patientName}, {e.age}</td>
                    <td className={td}>{e.emergencyCategory ?? "—"}</td>
                    <td className={td}><StatusBadge value={e.severity} /></td>
                    <td className={td}><StatusBadge value={e.status} /></td>
                    <td className={td}>{e.dispatch?.ambulance.vehicleNo ?? "—"}</td>
                    <td className={td}>{e.dispatch?.hospital.name ?? "—"}</td>
                    <td className={td}>{e.dispatch ? `${e.dispatch.ambulanceToPatientMin} min` : "—"}</td>
                    <td className={td}><Link className="text-blue-400 underline" href={`/emergency/result/${e.id}`}>View</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className={card}>
          <h2 className="font-semibold mb-3">🏥 Hospital Availability</h2>
          <table className="w-full">
            <thead><tr><th className={th}>Hospital</th><th className={th}>Beds</th><th className={th}>ICU</th><th className={th}>Vent</th><th className={th}>Specializations</th></tr></thead>
            <tbody>
              {hospitals.map((h) => (
                <tr key={h.id}>
                  <td className={td}>{h.name}</td>
                  <td className={td}>{h.resources?.generalBedsAvailable ?? 0}</td>
                  <td className={td}>{h.resources?.icuBedsAvailable ?? 0}</td>
                  <td className={td}>{h.resources?.ventilatorsAvailable ?? 0}</td>
                  <td className={`${td} text-xs text-slate-400`}>{h.resources?.specializations.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={card}>
          <h2 className="font-semibold mb-3">🚑 Ambulance Fleet</h2>
          <table className="w-full">
            <thead><tr><th className={th}>Vehicle</th><th className={th}>Status</th><th className={th}>Equipment</th></tr></thead>
            <tbody>
              {ambulances.map((a) => (
                <tr key={a.id}>
                  <td className={td}>{a.vehicleNo}</td>
                  <td className={td}><StatusBadge value={a.status} /></td>
                  <td className={`${td} text-xs text-slate-400`}>{a.equipment.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
