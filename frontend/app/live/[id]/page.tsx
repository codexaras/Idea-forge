"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Shell from "@/components/ops/Shell";
import StatusBadge from "@/components/dashboard/StatusBadge";

const EmergencyMap = dynamic(() => import("@/components/map/EmergencyMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full glass-card animate-pulse rounded-xl" />,
});

interface Emergency {
  id: string;
  patientName: string;
  age: number;
  symptoms: string;
  address: string;
  latitude?: number | null;
  longitude?: number | null;
  severity?: string | null;
  emergencyCategory?: string | null;
  status: string;
  dispatch?: {
    ambulanceToPatientKm: number;
    ambulanceToPatientMin: number;
    patientToHospitalKm: number;
    patientToHospitalMin: number;
    routeToPatientGeometry?: { coordinates: [number, number][] } | null;
    routeToHospitalGeometry?: { coordinates: [number, number][] } | null;
    status: string;
    hospital: { name: string; address: string; latitude: number; longitude: number; resources?: { generalBedsAvailable: number; icuBedsAvailable: number; ventilatorsAvailable: number } | null };
    ambulance: { vehicleNo: string; latitude: number; longitude: number; equipment: string[]; carrier?: string | null; driverName?: string | null; driverPhone?: string | null; status?: string };
  } | null;
}
interface Hospital { id: string; name: string; latitude: number; longitude: number; distance_km: number; available: boolean; general_beds_available: number; icu_beds_available: number }
interface Ambulance { id: string; vehicleNo: string; status: string }

export default function LiveOps({ params }: { params: { id: string } }) {
  const [data, setData] = useState<Emergency | null>(null);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [fleet, setFleet] = useState<Ambulance[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const e = await fetch(`/api/emergencies/${params.id}`).then((r) => (r.ok ? r.json() : Promise.reject()));
        const [h, a] = await Promise.all([
          e.latitude != null && e.longitude != null
            ? fetch(`/api/hospitals/nearby?lat=${e.latitude}&lon=${e.longitude}`).then((r) => r.json())
            : Promise.resolve([]),
          fetch("/api/ambulances").then((r) => r.json()),
        ]);
        if (live) { setData(e); setHospitals(h); setFleet(a); }
      } catch { if (live) setError("Could not load this incident."); }
    }
    load();
    const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, [params.id]);

  if (error) return <Shell title="Live Operations"><p className="text-error p-8">{error}</p></Shell>;
  if (!data) return <Shell title="Live Operations"><p className="text-on-surface-variant p-8 animate-pulse">Connecting to live operations…</p></Shell>;

  const d = data.dispatch;
  const caseId = `CASE #${data.id.slice(-6).toUpperCase()}`;

  return (
    <Shell title="Live Operations">
      <div className="relative h-[calc(100vh-7.5rem)] rounded-xl overflow-hidden">
        {/* Map */}
        <div className="absolute inset-0 z-0">
          {d && data.latitude != null && data.longitude != null ? (
            <EmergencyMap
              patient={{ lat: data.latitude, lon: data.longitude, label: data.patientName }}
              ambulance={{ lat: d.ambulance.latitude, lon: d.ambulance.longitude, label: d.ambulance.vehicleNo, status: "EN ROUTE TO PATIENT", carrier: d.ambulance.carrier, driverName: d.ambulance.driverName, driverPhone: d.ambulance.driverPhone }}
              hospital={{ lat: d.hospital.latitude, lon: d.hospital.longitude, label: d.hospital.name }}
              routeToPatient={d.routeToPatientGeometry?.coordinates ?? null}
              routeToHospital={d.routeToHospitalGeometry?.coordinates ?? null}
              otherHospitals={hospitals
                .filter((h) => h.name !== d.hospital.name)
                .map((h) => ({ lat: h.latitude, lon: h.longitude, label: h.name, detail: `${h.available ? "Available" : "Full"} · Beds ${h.general_beds_available} · ICU ${h.icu_beds_available}` }))}
              fullHeight
            />
          ) : (
            <div className="h-full w-full bg-surface-container-lowest flex items-center justify-center">
              <p className="text-on-surface-variant">No dispatch geometry — {data.status}</p>
            </div>
          )}
        </div>

        {/* Left: Active incident */}
        <section className="absolute left-3 top-3 bottom-3 w-[19rem] z-10 pointer-events-none hidden md:block">
          <div className="glass-panel rounded-xl h-full flex flex-col overflow-hidden pointer-events-auto">
            <div className="p-4 border-b border-white/10 flex justify-between items-center bg-primary/5">
              <div>
                <h2 className="text-label-md uppercase tracking-widest text-primary font-bold">Active Incident</h2>
                <p className="text-headline-md text-white font-semibold">{caseId}</p>
              </div>
              <span className="material-symbols-outlined text-primary status-pulse mso-fill">emergency</span>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div>
                <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Type</label>
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-error">monitor_heart</span>
                  <span className="text-[20px] font-bold">{data.emergencyCategory ?? "Assessing…"}</span>
                </div>
                <div className="mt-2 flex gap-2">
                  <StatusBadge value={data.severity} />
                  <StatusBadge value={data.status} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Patient</label>
                  <p className="text-body-md">{data.patientName}, {data.age}</p>
                </div>
                <div>
                  <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Assigned Unit</label>
                  <p className="text-body-md text-tertiary font-bold">🚑 {d?.ambulance.vehicleNo ?? "—"}</p>
                  {d && (
                    <p className="text-label-md text-secondary font-bold uppercase flex items-center gap-1 mt-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-pulse inline-block" />
                      En route to patient
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Destination</label>
                <p className="text-body-md text-secondary">{d?.hospital.name ?? "—"}</p>
              </div>
              {d && (
                <div className="bg-surface-container-high rounded-lg p-4 border border-white/5">
                  <div className="flex justify-between items-end mb-2">
                    <span className="text-label-md uppercase text-on-surface-variant">Est. Arrival</span>
                    <span className="text-headline-lg text-primary">{d.ambulanceToPatientMin} min</span>
                  </div>
                  <div className="h-1.5 bg-surface-container rounded-full overflow-hidden">
                    <div className="h-full bg-primary w-2/3 shadow-[0_0_8px_rgba(255,179,173,0.5)]" />
                  </div>
                  <p className="text-label-md text-on-surface-variant mt-2 uppercase">
                    Then {d.patientToHospitalMin} min to hospital · {(d.ambulanceToPatientKm + d.patientToHospitalKm).toFixed(1)} km total
                  </p>
                </div>
              )}
              {d && (
                <div className="bg-tertiary/5 border border-tertiary/20 rounded-lg p-4">
                  <label className="text-label-md uppercase text-tertiary block mb-2 font-bold">🚑 Your Ambulance Crew</label>
                  <p className="text-body-sm text-on-surface-variant">{d.ambulance.carrier ?? "108 City EMS Fleet"}</p>
                  <p className="text-body-md font-bold mt-1">{d.ambulance.driverName ?? "On-duty paramedic"}</p>
                  {d.ambulance.driverPhone && (
                    <a
                      href={`tel:${d.ambulance.driverPhone}`}
                      className="mt-3 w-full py-2.5 rounded-lg bg-secondary-container text-on-secondary-container font-bold flex items-center justify-center gap-2 hover:brightness-110 transition"
                    >
                      <span className="material-symbols-outlined mso-fill text-[20px]">call</span>
                      Call driver · {d.ambulance.driverPhone}
                    </a>
                  )}
                </div>
              )}
              <div>
                <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Symptoms</label>
                <p className="text-body-sm text-on-surface-variant">{data.symptoms}</p>
              </div>
              <div>
                <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Location</label>
                <p className="text-body-sm text-on-surface-variant">{data.address}</p>
              </div>
            </div>
            <div className="p-3 bg-white/5">
              <Link href="/dashboard" className="block w-full py-2 text-center bg-outline-variant text-on-surface rounded font-bold hover:bg-outline transition-colors text-body-sm">
                Open Ops Dashboard
              </Link>
            </div>
          </div>
        </section>

        {/* Right: fleet + hospital capacity */}
        <section className="absolute right-3 top-3 z-10 w-72 space-y-3 hidden lg:block">
          <div className="glass-panel rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-label-md uppercase text-tertiary font-bold">Fleet Status</h3>
              <span className="text-label-md bg-tertiary/10 text-tertiary px-2 py-0.5 rounded">
                {fleet.filter((a) => a.status === "AVAILABLE").length}/{fleet.length} AVAILABLE
              </span>
            </div>
            <div className="space-y-2 max-h-40 overflow-y-auto">
              {fleet.map((a) => (
                <div key={a.id} className="flex items-center justify-between border-b border-white/5 pb-1.5">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${a.status === "AVAILABLE" ? "bg-secondary" : a.status === "ASSIGNED" ? "bg-error" : "bg-surface-container-highest"}`} />
                    <span className="text-body-sm font-bold">{a.vehicleNo}</span>
                  </div>
                  <span className="text-body-sm text-on-surface-variant capitalize">{a.status.toLowerCase()}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="glass-panel rounded-xl p-4">
            <h3 className="text-label-md uppercase text-secondary font-bold mb-3">Hospital Capacity</h3>
            <div className="space-y-3 max-h-56 overflow-y-auto">
              {hospitals.map((h) => {
                const beds = h.general_beds_available + h.icu_beds_available;
                const pct = h.available ? Math.max(8, Math.min(95, 100 - beds * 4)) : 100;
                const color = pct > 85 ? "bg-error-container" : pct > 60 ? "bg-tertiary" : "bg-secondary";
                return (
                  <div key={h.id} className="space-y-1">
                    <div className="flex justify-between text-body-sm">
                      <span className="truncate pr-2">{h.name}</span>
                      <span className="text-on-surface-variant shrink-0">{h.available ? `${beds} beds` : "FULL"}</span>
                    </div>
                    <div className="h-1 bg-surface-container rounded-full overflow-hidden">
                      <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Mobile summary */}
        <div className="absolute bottom-3 left-3 right-3 z-10 md:hidden">
          <div className="glass-panel rounded-xl p-4 flex items-center justify-between gap-3">
            <div>
              <p className="font-bold">{data.emergencyCategory ?? "Assessing…"}</p>
              <p className="text-body-sm text-on-surface-variant">{d ? `${d.ambulance.vehicleNo} → ${d.hospital.name}` : data.status}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {d?.ambulance.driverPhone && (
                <a href={`tel:${d.ambulance.driverPhone}`} className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <span className="material-symbols-outlined mso-fill text-[20px]">call</span>
                </a>
              )}
              {d && <span className="text-headline-md text-primary font-bold">{d.ambulanceToPatientMin}m</span>}
            </div>
          </div>
        </div>
      </div>
      <p className="text-label-md text-on-surface-variant/60 uppercase tracking-widest mt-2 text-center">
        ETAs are route-based estimates · grey pins = hospitals not selected for this incident
      </p>
    </Shell>
  );
}
