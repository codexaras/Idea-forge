"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Shell from "@/components/ops/Shell";
import StatusBadge from "@/components/dashboard/StatusBadge";

const LiveHospitalsMap = dynamic(() => import("@/components/map/LiveHospitalsMap"), {
  ssr: false,
  loading: () => <div className="h-[340px] glass-card animate-pulse rounded-xl" />,
});

interface Hospital {
  id: string; name: string; distance_km: number; available: boolean;
  care_level: "ADVANCED" | "GENERAL" | "BASIC";
  general_beds_available: number; icu_beds_available: number; ventilators_available: number;
  specializations: string[];
}
interface Ambulance { id: string; vehicleNo: string; status: string; equipment: string[] }
interface Emergency {
  id: string; patientName: string; age: number; symptoms: string;
  severity?: string | null; emergencyCategory?: string | null; status: string; createdAt: string;
  recordsShared?: boolean;
  dispatch?: { ambulanceToPatientMin: number; patientToHospitalMin: number; hospital: { name: string }; ambulance: { vehicleNo: string } } | null;
}

export default function Dashboard() {
  const [emergencies, setEmergencies] = useState<Emergency[]>([]);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loc, setLoc] = useState<{ lat: number; lon: number } | null>(null);

  async function refresh() {
    try {
      const [e, a] = await Promise.all([
        fetch("/api/emergencies").then((r) => r.json()),
        fetch("/api/ambulances").then((r) => r.json()),
      ]);
      setEmergencies(e); setAmbulances(a); setLoaded(true);
    } catch { /* keep last data */ }
  }

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setLoc({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => undefined,
      { enableHighAccuracy: true, timeout: 8000 }
    );
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, []);

  const active = emergencies.filter((e) => ["DISPATCHED", "ASSESSING", "EN_ROUTE_TO_PATIENT", "EN_ROUTE_TO_HOSPITAL"].includes(e.status));
  const availableAmb = ambulances.filter((a) => a.status === "AVAILABLE");
  const readyHospitals = hospitals.filter((h) => h.available);
  const critical = emergencies.filter((e) => e.severity === "CRITICAL" && e.status !== "COMPLETED");
  // hospital name -> incoming ambulance (each receiving hospital sees its inbound unit)
  const inbound = new Map<string, { vehicleNo: string; eta: number }>();
  for (const e of active) {
    if (e.dispatch) inbound.set(e.dispatch.hospital.name, { vehicleNo: e.dispatch.ambulance.vehicleNo, eta: e.dispatch.patientToHospitalMin });
  }

  const th = "px-4 py-3 text-left text-label-md uppercase tracking-widest text-on-surface-variant";
  const td = "px-4 py-3 text-body-sm border-t border-white/5";

  if (!loaded)
    return <Shell title="Dashboard"><p className="text-on-surface-variant p-8 animate-pulse">Syncing operations data…</p></Shell>;

  return (
    <Shell title="Dashboard">
      <div className="py-6 flex flex-col gap-6 max-w-7xl mx-auto">
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-panel p-6 rounded-xl emergency-glow">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-label-md text-on-surface-variant uppercase font-bold tracking-widest">Active Emergencies</p>
                <h2 className="text-display-lg font-black text-primary-container leading-none mt-2">{String(active.length).padStart(2, "0")}</h2>
              </div>
              <span className="material-symbols-outlined text-primary-container p-2 bg-primary-container/10 rounded-lg">priority_high</span>
            </div>
            <p className="text-body-sm text-on-surface-variant mt-4">{critical.length} critical severity</p>
          </div>
          <div className="glass-panel p-6 rounded-xl">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-label-md text-on-surface-variant uppercase font-bold tracking-widest">Available Ambulances</p>
                <h2 className="text-display-lg font-black text-secondary leading-none mt-2">{String(availableAmb.length).padStart(2, "0")}</h2>
              </div>
              <span className="material-symbols-outlined text-secondary p-2 bg-secondary/10 rounded-lg">ambulance</span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <div className="flex-1 bg-surface-container-highest h-1 rounded-full overflow-hidden">
                <div className="bg-secondary h-full" style={{ width: `${ambulances.length ? Math.round((availableAmb.length / ambulances.length) * 100) : 0}%` }} />
              </div>
              <span className="text-label-md text-secondary">{ambulances.length ? Math.round((availableAmb.length / ambulances.length) * 100) : 0}%</span>
            </div>
          </div>
          <div className="glass-panel p-6 rounded-xl">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-label-md text-on-surface-variant uppercase font-bold tracking-widest">Hospitals Ready</p>
                <h2 className="text-display-lg font-black text-tertiary leading-none mt-2">{String(readyHospitals.length).padStart(2, "0")}</h2>
              </div>
              <span className="material-symbols-outlined text-tertiary p-2 bg-tertiary/10 rounded-lg">local_hospital</span>
            </div>
            <p className="text-body-sm text-on-surface-variant italic mt-4">{hospitals.length - readyHospitals.length} full / diverting · near your location</p>
          </div>
          <div className="glass-panel p-6 rounded-xl border-primary-container/30">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-label-md text-on-surface-variant uppercase font-bold tracking-widest">Critical Cases</p>
                <h2 className="text-display-lg font-black text-primary leading-none mt-2">{String(critical.length).padStart(2, "0")}</h2>
              </div>
              <span className="material-symbols-outlined text-primary p-2 bg-primary/10 rounded-lg">warning</span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <p className="text-body-sm text-primary font-bold">Autonomous dispatch active</p>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-12 lg:col-span-8 glass-panel rounded-xl">
            <div className="p-5 border-b border-white/5 flex justify-between items-center">
              <h3 className="text-headline-md font-bold">Recent Emergency Requests</h3>
              <Link href="/dispatch" className="text-label-md text-primary font-bold uppercase hover:underline">+ New Intake</Link>
            </div>
            {emergencies.length === 0 ? (
              <p className="p-6 text-body-sm text-on-surface-variant">
                No emergencies yet. Use <Link className="text-primary underline" href="/">Voice SOS</Link> or the intake form.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-surface-container/50 border-b border-white/5">
                    <tr>
                      <th className={th}>Patient / ID</th>
                      <th className={th}>Severity</th>
                      <th className={th}>Hospital</th>
                      <th className={th}>ETA</th>
                      <th className={th}>Status</th>
                      <th className={th}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {emergencies.map((e) => (
                      <tr key={e.id} className="hover:bg-white/[0.02] transition-colors group">
                        <td className={td}>
                          <div className="flex flex-col">
                            <span className="font-bold text-on-surface">
                              {e.patientName} {e.recordsShared && <span title="Medical records shared">🩺</span>}
                            </span>
                            <span className="text-on-surface-variant">Case #{e.id.slice(-6).toUpperCase()}</span>
                          </div>
                        </td>
                        <td className={td}><StatusBadge value={e.severity} /></td>
                        <td className={`${td} text-on-surface-variant`}>{e.dispatch?.hospital.name ?? "—"}</td>
                        <td className={`${td} font-bold text-secondary`}>{e.dispatch ? `${e.dispatch.ambulanceToPatientMin} min` : "—"}</td>
                        <td className={td}><StatusBadge value={e.status} /></td>
                        <td className={`${td} text-right`}>
                          <Link href={`/live/${e.id}`} className="material-symbols-outlined text-on-surface-variant opacity-40 group-hover:opacity-100 transition-opacity">
                            open_in_new
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="col-span-12 lg:col-span-4 glass-panel p-6 rounded-xl">
            <div className="flex items-center gap-2 border-b border-white/5 pb-4 mb-4">
              <span className="material-symbols-outlined text-tertiary">analytics</span>
              <h3 className="text-headline-md font-bold">Hospital Capacity</h3>
            </div>
            {!loc && <p className="text-body-sm text-on-surface-variant">Enable location access to scan hospitals around you.</p>}
            <div className="space-y-5 max-h-96 overflow-y-auto pr-1">
              {hospitals.map((h) => {
                const gen = h.general_beds_available;
                const icu = h.icu_beds_available;
                const beds = gen + icu;
                const pct = h.available ? Math.max(8, Math.min(95, 100 - beds * 4)) : 100;
                const color = pct > 85 ? "bg-error-container" : pct > 60 ? "bg-tertiary" : "bg-secondary";
                const tag = !h.available ? ["Full — diverting", "text-error"] : pct > 60 ? ["Warning", "text-tertiary"] : ["Optimal", "text-secondary"];
                return (
                  <div key={h.id} className="space-y-1.5">
                    <div className="flex justify-between text-body-sm gap-2">
                      <span className="font-bold truncate">{h.name}</span>
                      <span className="text-on-surface-variant shrink-0">{h.distance_km} km · {pct}% load</span>
                    </div>
                    <div className="w-full bg-surface-container-highest h-2 rounded-full overflow-hidden">
                      <div className={`${color} h-full transition-all duration-1000`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex justify-between text-[10px] uppercase tracking-widest text-on-surface-variant">
                      <span>{gen} beds · {icu} ICU left</span>
                      <span className={`${tag[1]} font-bold`}>{tag[0]}</span>
                    </div>
                    {inbound.has(h.name) && (
                      <div className="flex items-center gap-1.5 text-label-md font-bold text-tertiary bg-tertiary/10 border border-tertiary/20 rounded px-2 py-1 mt-1">
                        <span className="animate-pulse">🚑</span>
                        AMBULANCE INBOUND · {inbound.get(h.name)!.vehicleNo} · ~{inbound.get(h.name)!.eta} MIN OUT
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-12 gap-6 items-start">
          <div className="col-span-12 lg:col-span-4 glass-panel p-6 rounded-xl">
            <div className="flex items-center justify-between border-b border-white/5 pb-4 mb-4">
              <h3 className="text-headline-md font-bold">Fleet Status</h3>
              <span className="text-label-md bg-tertiary/10 text-tertiary px-2 py-0.5 rounded">
                {availableAmb.length}/{ambulances.length} ACTIVE
              </span>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {ambulances.map((a) => (
                <div key={a.id} className="flex items-center justify-between border-b border-white/5 pb-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${a.status === "AVAILABLE" ? "bg-secondary" : a.status === "ASSIGNED" ? "bg-error animate-pulse" : "bg-surface-container-highest"}`} />
                    <span className="text-body-sm font-bold">{a.vehicleNo}</span>
                  </div>
                  <StatusBadge value={a.status} />
                </div>
              ))}
            </div>
          </div>
          <div className="col-span-12 lg:col-span-8 glass-panel p-4 rounded-xl">
            <LiveHospitalsMap
              coords={loc}
              source="gps"
              onHospitals={(h) => setHospitals(h as unknown as Hospital[])}
            />
          </div>
        </section>
      </div>
    </Shell>
  );
}
