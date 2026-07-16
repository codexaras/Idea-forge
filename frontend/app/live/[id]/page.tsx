"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Shell from "@/components/ops/Shell";
import StatusBadge from "@/components/dashboard/StatusBadge";
import { pushNotificationOnce, requestNotifyPermission } from "@/lib/notify";

const EmergencyMap = dynamic(() => import("@/components/map/EmergencyMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full glass-card animate-pulse rounded-xl" />,
});

const SIM_SPEED = 6; // demo time compression: 6 sim-minutes per real minute
const PICKUP_SIM_SECONDS = 60;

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
  recordsShared?: boolean;
  medicalSummary?: string | null;
  dispatch?: {
    createdAt: string;
    ambulanceToPatientKm: number;
    ambulanceToPatientMin: number;
    patientToHospitalKm: number;
    patientToHospitalMin: number;
    routeToPatientGeometry?: { coordinates: [number, number][] } | null;
    routeToHospitalGeometry?: { coordinates: [number, number][] } | null;
    status: string;
    hospital: { name: string; address: string; latitude: number; longitude: number; resources?: { generalBedsAvailable: number; icuBedsAvailable: number; ventilatorsAvailable: number; specializations?: string[] } | null };
    ambulance: { vehicleNo: string; latitude: number; longitude: number; equipment: string[]; carrier?: string | null; driverName?: string | null; driverPhone?: string | null };
  } | null;
}
interface Hospital { id: string; name: string; latitude: number; longitude: number; distance_km: number; available: boolean; general_beds_available: number; icu_beds_available: number }

type SimPhase = "to_patient" | "at_patient" | "to_hospital" | "done";

function interpolate(coords: [number, number][] | undefined | null, from: [number, number], to: [number, number], f: number): { lat: number; lon: number } {
  const path = coords && coords.length >= 2 ? coords : [[from[1], from[0]], [to[1], to[0]]] as [number, number][];
  // cumulative lengths
  let total = 0;
  const segs: number[] = [0];
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i - 1][0];
    const dy = path[i][1] - path[i - 1][1];
    total += Math.sqrt(dx * dx + dy * dy);
    segs.push(total);
  }
  if (total === 0) return { lat: path[0][1], lon: path[0][0] };
  const target = Math.min(1, Math.max(0, f)) * total;
  for (let i = 1; i < path.length; i++) {
    if (segs[i] >= target) {
      const segF = (target - segs[i - 1]) / (segs[i] - segs[i - 1] || 1);
      return {
        lon: path[i - 1][0] + (path[i][0] - path[i - 1][0]) * segF,
        lat: path[i - 1][1] + (path[i][1] - path[i - 1][1]) * segF,
      };
    }
  }
  return { lat: path[path.length - 1][1], lon: path[path.length - 1][0] };
}

function firstAid(category?: string | null): string[] {
  const c = (category ?? "").toLowerCase();
  if (c.includes("cardiac") || c.includes("heart"))
    return [
      "Help the person sit down, knees bent, leaning slightly forward — keep them calm and still",
      "Loosen tight clothing around the neck and chest",
      "If they become unresponsive and stop breathing normally, start chest compressions — hard and fast in the centre of the chest",
      "Do not give food or water; do not leave them alone",
    ];
  if (c.includes("stroke"))
    return [
      "Note the time symptoms started — the hospital team will ask",
      "Lay the person on their side with head slightly raised; nothing to eat or drink",
      "Keep them still and calm; loosen tight clothing",
      "If unresponsive, check breathing and keep the airway clear",
    ];
  if (c.includes("trauma") || c.includes("injury"))
    return [
      "Do NOT move the injured limb or try to straighten it — keep it exactly as it is",
      "Support the limb with a cushion, rolled cloth or makeshift splint",
      "Press firmly with clean cloth on any bleeding wound",
      "Keep the person warm and still; watch for dizziness or pale skin",
    ];
  if (c.includes("respiratory") || c.includes("breath"))
    return [
      "Sit the person upright — do not lay them flat",
      "Loosen tight clothing; open a window for fresh air",
      "If they have a prescribed inhaler, help them use it",
      "Keep them calm — slow breathing together helps",
    ];
  if (c.includes("burn"))
    return [
      "Cool the burn under cool running water for 20 minutes — no ice",
      "Remove rings/watches near the burn before swelling starts",
      "Cover loosely with clean cling film or a clean cloth — no creams, no bursting blisters",
    ];
  return [
    "Keep the person calm, comfortable and warm",
    "Do not give food, water or medicines unless prescribed",
    "Watch their breathing and responsiveness until the crew arrives",
    "Keep the phone line free — the ambulance crew may call you",
  ];
}

const PHASE_LABEL: Record<SimPhase, string> = {
  to_patient: "EN ROUTE TO PATIENT",
  at_patient: "ARRIVED — PICKING UP PATIENT",
  to_hospital: "PATIENT ONBOARD — TO HOSPITAL",
  done: "ARRIVED AT HOSPITAL",
};

export default function LiveOps({ params }: { params: { id: string } }) {
  const [data, setData] = useState<Emergency | null>(null);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const lastPhaseRef = useRef<SimPhase | null>(null);

  useEffect(() => {
    requestNotifyPermission();
    let live = true;
    async function load() {
      try {
        const e = await fetch(`/api/emergencies/${params.id}`).then((r) => (r.ok ? r.json() : Promise.reject()));
        const h = e.latitude != null && e.longitude != null
          ? await fetch(`/api/hospitals/nearby?lat=${e.latitude}&lon=${e.longitude}`).then((r) => r.json()).catch(() => [])
          : [];
        if (live) { setData(e); setHospitals(h); }
      } catch { if (live) setError("Could not load this incident."); }
    }
    load();
    const t = setInterval(load, 8000);
    const sim = setInterval(() => setTick((x) => x + 1), 1000);
    return () => { live = false; clearInterval(t); clearInterval(sim); };
  }, [params.id]);

  const d = data?.dispatch;
  const plat = data?.latitude, plon = data?.longitude;

  // ---- LIVE MOVEMENT SIMULATION ----
  const sim = useMemo(() => {
    if (!d || plat == null || plon == null) return null;
    const t0 = new Date(d.createdAt).getTime();
    const elapsedSim = Math.max(0, ((Date.now() - t0) / 1000) * SIM_SPEED); // simulated seconds
    const leg1 = Math.max(60, d.ambulanceToPatientMin * 60);
    const leg2 = Math.max(60, d.patientToHospitalMin * 60);

    let phase: SimPhase, pos: { lat: number; lon: number }, remainMin = 0;
    if (elapsedSim < leg1) {
      phase = "to_patient";
      pos = interpolate(d.routeToPatientGeometry?.coordinates, [d.ambulance.latitude, d.ambulance.longitude], [plat, plon], elapsedSim / leg1);
      remainMin = (leg1 - elapsedSim) / 60;
    } else if (elapsedSim < leg1 + PICKUP_SIM_SECONDS) {
      phase = "at_patient";
      pos = { lat: plat, lon: plon };
      remainMin = d.patientToHospitalMin;
    } else if (elapsedSim < leg1 + PICKUP_SIM_SECONDS + leg2) {
      phase = "to_hospital";
      const f = (elapsedSim - leg1 - PICKUP_SIM_SECONDS) / leg2;
      pos = interpolate(d.routeToHospitalGeometry?.coordinates, [plat, plon], [d.hospital.latitude, d.hospital.longitude], f);
      remainMin = (leg2 - (elapsedSim - leg1 - PICKUP_SIM_SECONDS)) / 60;
    } else {
      phase = "done";
      pos = { lat: d.hospital.latitude, lon: d.hospital.longitude };
      remainMin = 0;
    }
    return { phase, pos, remainMin };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, plat, plon, Math.floor(Date.now() / 1000)]);

  // ---- MILESTONE NOTIFICATIONS + STATUS UPDATES ----
  useEffect(() => {
    if (!sim || !d || !data) return;
    const id = data.id;
    if (sim.phase !== lastPhaseRef.current) {
      lastPhaseRef.current = sim.phase;
      const unit = d.ambulance.vehicleNo;
      if (sim.phase === "to_patient") {
        pushNotificationOnce(`${id}-assigned`, "Ambulance assigned", `${unit} on the way · ETA ${d.ambulanceToPatientMin} min · Driver ${d.ambulance.driverName ?? "paramedic"} → ${d.hospital.name}`);
        fetch(`/api/emergencies/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "EN_ROUTE_TO_PATIENT" }) }).catch(() => undefined);
      } else if (sim.phase === "at_patient") {
        pushNotificationOnce(`${id}-arrived`, "Ambulance has reached you", `${unit} has arrived at your location. Crew is picking up the patient.`);
        fetch(`/api/emergencies/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "PATIENT_PICKED_UP" }) }).catch(() => undefined);
      } else if (sim.phase === "to_hospital") {
        pushNotificationOnce(`${id}-pickup`, "Patient onboard", `Heading to ${d.hospital.name} · ETA ${d.patientToHospitalMin} min. The hospital has been alerted.`);
        fetch(`/api/emergencies/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "EN_ROUTE_TO_HOSPITAL" }) }).catch(() => undefined);
      } else if (sim.phase === "done") {
        pushNotificationOnce(`${id}-hospital`, "Arrived at hospital", `Patient has reached ${d.hospital.name}. Emergency team is taking over.`);
        fetch(`/api/emergencies/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "COMPLETED" }) }).catch(() => undefined);
      }
    }
  }, [sim, d, data]);

  if (error) return <Shell title="Live Operations"><p className="text-error p-8">{error}</p></Shell>;
  if (!data) return <Shell title="Live Operations"><p className="text-on-surface-variant p-8 animate-pulse">Connecting to live operations…</p></Shell>;

  const caseId = `CASE #${data.id.slice(-6).toUpperCase()}`;
  const steps: { key: SimPhase | "assigned"; label: string }[] = [
    { key: "assigned", label: "Ambulance dispatched" },
    { key: "at_patient", label: "Reached patient" },
    { key: "to_hospital", label: "Patient onboard" },
    { key: "done", label: "Arrived at hospital" },
  ];
  const phaseOrder: (SimPhase | "assigned")[] = ["assigned", "at_patient", "to_hospital", "done"];
  const currentIdx = sim ? (sim.phase === "to_patient" ? 0 : phaseOrder.indexOf(sim.phase)) : 0;

  return (
    <Shell title="Live Operations">
      <div className="relative h-[calc(100vh-7.5rem)] rounded-xl overflow-hidden">
        <div className="absolute inset-0 z-0">
          {d && plat != null && plon != null && sim ? (
            <EmergencyMap
              patient={{ lat: plat, lon: plon, label: data.patientName }}
              ambulance={{ lat: sim.pos.lat, lon: sim.pos.lon, label: d.ambulance.vehicleNo, status: PHASE_LABEL[sim.phase], carrier: d.ambulance.carrier, driverName: d.ambulance.driverName, driverPhone: d.ambulance.driverPhone }}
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
              <p className="text-on-surface-variant">No dispatch yet — {data.status}</p>
            </div>
          )}
        </div>

        {/* Left: Active incident */}
        <section className="absolute left-3 top-3 bottom-3 w-[19rem] z-10 pointer-events-none hidden md:block">
          <div className="glass-panel rounded-xl h-full flex flex-col overflow-hidden pointer-events-auto">
            <div className="p-4 border-b border-white/10 flex justify-between items-center bg-primary/5">
              <div>
                <h2 className="text-label-md uppercase tracking-widest text-primary font-bold">Active Incident</h2>
                <p className="font-display text-headline-md text-white font-bold mono-id">{caseId}</p>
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
                <div className="mt-2 flex gap-2 flex-wrap">
                  <StatusBadge value={data.severity} />
                  <StatusBadge value={data.status} />
                </div>
              </div>

              {/* LIVE OPERATION TIMELINE */}
              {sim && d && (
                <div className="bg-surface-container-high rounded-lg p-4 border border-white/5">
                  <div className="flex justify-between items-end mb-3">
                    <span className="text-label-md uppercase text-on-surface-variant">Live Status</span>
                    {sim.phase !== "done" && (
                      <span className="num text-headline-lg text-primary font-bold">{Math.max(1, Math.ceil(sim.remainMin))} min</span>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {steps.map((s, i) => {
                      const reached = i <= currentIdx;
                      const active = i === currentIdx && sim.phase !== "done";
                      return (
                        <div key={s.key} className="flex items-center gap-2">
                          <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${reached ? "bg-secondary text-on-secondary" : "bg-surface-container-highest text-on-surface-variant"} ${active ? "animate-pulse ring-2 ring-secondary/40" : ""}`}>
                            {reached && !active ? "✓" : i + 1}
                          </span>
                          <span className={`text-body-sm ${reached ? "text-on-surface font-bold" : "text-on-surface-variant"}`}>{s.label}</span>
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-label-md uppercase text-secondary font-bold mt-3 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-secondary animate-pulse inline-block" />
                    {PHASE_LABEL[sim.phase]}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Patient</label>
                  <p className="text-body-md">{data.patientName}{data.age > 0 ? `, ${data.age}` : ""}</p>
                </div>
                <div>
                  <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Assigned Unit</label>
                  <p className="text-body-md text-tertiary font-bold">{d?.ambulance.vehicleNo ?? "—"}</p>
                </div>
              </div>
              <div>
                <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Destination</label>
                <p className="text-body-md text-secondary font-bold">{d?.hospital.name ?? "—"}</p>
                {(() => {
                  const ph = d?.hospital.address?.match(/Ph (\+?[\d ]{8,16})/)?.[1];
                  return ph ? (
                    <a href={`tel:${ph}`} className="num text-body-sm text-secondary flex items-center gap-1">
                      <span className="material-symbols-outlined" style={{ fontSize: 15 }}>call</span>{ph}
                    </a>
                  ) : null;
                })()}
                {d?.hospital.resources?.specializations && d.hospital.resources.specializations.length > 0 && (
                  <p className="text-label-md uppercase text-on-surface-variant mt-0.5">
                    ✓ Matched care: {d.hospital.resources.specializations.join(" · ")}
                  </p>
                )}
              </div>
              {d && (
                <div className="bg-tertiary/5 border border-tertiary/20 rounded-lg p-4">
                  <label className="panel-title mb-2"><span className="material-symbols-outlined">ambulance</span>Your Ambulance Crew</label>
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
              <div className="bg-primary/5 border border-primary/20 rounded-lg p-4">
                <label className="panel-title mb-2"><span className="material-symbols-outlined">healing</span>While You Wait — First Aid</label>
                <ol className="space-y-1.5 list-none">
                  {firstAid(data.emergencyCategory).map((step, i) => (
                    <li key={i} className="text-body-sm text-on-surface-variant flex gap-2">
                      <span className="num text-primary font-bold shrink-0">{i + 1}.</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
                <p className="text-[10px] uppercase tracking-widest text-on-surface-variant/50 mt-2">General guidance only — follow the crew&apos;s instructions on arrival</p>
              </div>
              {data.recordsShared && data.medicalSummary && (
                <div className="bg-secondary/5 border border-secondary/20 rounded-lg p-4">
                  <label className="text-label-md uppercase text-secondary block mb-2 font-bold">🩺 Medical Records Shared With Hospital</label>
                  <p className="text-body-sm text-on-surface-variant">{data.medicalSummary}</p>
                  <p className="text-label-md uppercase text-secondary/70 mt-2">✓ Sent because you reported for yourself</p>
                </div>
              )}
              <div>
                <label className="text-label-md uppercase text-on-surface-variant/60 block mb-1">Symptoms</label>
                <p className="text-body-sm text-on-surface-variant">{data.symptoms}</p>
              </div>
            </div>
            <div className="p-3 bg-white/5">
              <Link href="/dashboard" className="block w-full py-2 text-center bg-outline-variant text-on-surface rounded font-bold hover:bg-outline transition-colors text-body-sm">
                Open Ops Dashboard
              </Link>
            </div>
          </div>
        </section>

        {/* Mobile summary */}
        <div className="absolute bottom-3 left-3 right-3 z-10 md:hidden">
          <div className="glass-panel rounded-xl p-4 flex items-center justify-between gap-3">
            <div>
              <p className="font-bold">{sim ? PHASE_LABEL[sim.phase] : data.status}</p>
              <p className="text-body-sm text-on-surface-variant">{d ? `${d.ambulance.vehicleNo} → ${d.hospital.name}` : data.status}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {d?.ambulance.driverPhone && (
                <a href={`tel:${d.ambulance.driverPhone}`} className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <span className="material-symbols-outlined mso-fill text-[20px]">call</span>
                </a>
              )}
              {sim && sim.phase !== "done" && <span className="text-headline-md text-primary font-bold">{Math.max(0.1, sim.remainMin).toFixed(0)}m</span>}
            </div>
          </div>
        </div>
      </div>
      <p className="text-label-md text-on-surface-variant/60 uppercase tracking-widest mt-2 text-center">
        Live tracking (demo time compression {SIM_SPEED}×) · grey pins = hospitals not selected
      </p>
    </Shell>
  );
}
