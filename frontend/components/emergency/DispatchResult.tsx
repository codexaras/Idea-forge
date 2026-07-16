"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import StatusBadge from "@/components/dashboard/StatusBadge";

const EmergencyMap = dynamic(() => import("@/components/map/EmergencyMap"), {
  ssr: false,
  loading: () => <div className="h-[420px] rounded-xl bg-slate-900 animate-pulse" />,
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
    hospital: { name: string; address: string; latitude: number; longitude: number; resources?: { generalBedsAvailable: number; icuBedsAvailable: number; ventilatorsAvailable: number; specializations: string[] } | null };
    ambulance: { vehicleNo: string; latitude: number; longitude: number; equipment: string[] };
  } | null;
}

interface HospitalLite {
  id: string; name: string; latitude: number; longitude: number;
  resources?: { generalBedsAvailable: number; icuBedsAvailable: number } | null;
}

export default function DispatchResult({ id }: { id: string }) {
  const [data, setData] = useState<Emergency | null>(null);
  const [allHospitals, setAllHospitals] = useState<HospitalLite[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/emergencies/${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Not found"))))
      .then(setData)
      .catch(() => setError("Could not load this emergency."));
    fetch("/api/hospitals").then((r) => r.json()).then(setAllHospitals).catch(() => undefined);
  }, [id]);

  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <p className="text-slate-400 animate-pulse">Loading dispatch result…</p>;

  const d = data.dispatch;
  const card = "rounded-xl border border-slate-800 bg-slate-900 p-5";

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Dispatch Result</h1>
        <StatusBadge value={data.status} />
        {data.severity && <StatusBadge value={data.severity} />}
      </div>

      {data.status === "FAILED" && (
        <div className="rounded-lg border border-red-800 bg-red-950 p-4 text-red-300">
          Dispatch failed. This can happen when no suitable hospital or ambulance is
          available, or the address could not be located. Check the dashboard and try again.
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={card}>
          <h2 className="text-sm text-slate-400 mb-2">🧑 Patient</h2>
          <p className="font-semibold">{data.patientName}, {data.age}</p>
          <p className="text-sm text-slate-400 mt-1">{data.symptoms}</p>
          <p className="text-xs text-slate-500 mt-2">{data.address}</p>
        </div>
        <div className={card}>
          <h2 className="text-sm text-slate-400 mb-2">🧠 AI Assessment</h2>
          <p className="font-semibold">{data.emergencyCategory ?? "—"}</p>
          <div className="mt-2"><StatusBadge value={data.severity} /></div>
          <p className="text-xs text-slate-500 mt-2">Triage estimate — not a medical diagnosis</p>
        </div>
        <div className={card}>
          <h2 className="text-sm text-slate-400 mb-2">🚑 Ambulance</h2>
          {d ? (
            <>
              <p className="font-semibold">{d.ambulance.vehicleNo}</p>
              <p className="text-sm text-slate-400 mt-1">ETA to patient: <span className="text-orange-400 font-bold">{d.ambulanceToPatientMin} min</span> ({d.ambulanceToPatientKm} km)</p>
              <p className="text-xs text-slate-500 mt-2">{d.ambulance.equipment.join(", ")}</p>
            </>
          ) : <p className="text-slate-500">Not assigned</p>}
        </div>
        <div className={card}>
          <h2 className="text-sm text-slate-400 mb-2">🏥 Hospital</h2>
          {d ? (
            <>
              <p className="font-semibold">{d.hospital.name}</p>
              <p className="text-sm text-slate-400 mt-1">Patient → hospital: <span className="text-blue-400 font-bold">{d.patientToHospitalMin} min</span> ({d.patientToHospitalKm} km)</p>
              {d.hospital.resources && (
                <p className="text-xs text-slate-500 mt-2">
                  Beds {d.hospital.resources.generalBedsAvailable} · ICU {d.hospital.resources.icuBedsAvailable} · Vent {d.hospital.resources.ventilatorsAvailable}
                </p>
              )}
            </>
          ) : <p className="text-slate-500">Not assigned</p>}
        </div>
      </div>

      {d && data.latitude != null && data.longitude != null && (
        <div>
          <div className="flex gap-4 text-xs text-slate-400 mb-2">
            <span><span className="inline-block w-3 h-1 bg-orange-500 align-middle mr-1" /> Ambulance → patient</span>
            <span><span className="inline-block w-3 h-1 bg-blue-500 align-middle mr-1" /> Patient → hospital (dashed)</span>
          </div>
          <EmergencyMap
            patient={{ lat: data.latitude, lon: data.longitude, label: data.patientName }}
            ambulance={{ lat: d.ambulance.latitude, lon: d.ambulance.longitude, label: d.ambulance.vehicleNo }}
            hospital={{ lat: d.hospital.latitude, lon: d.hospital.longitude, label: d.hospital.name }}
            routeToPatient={d.routeToPatientGeometry?.coordinates ?? null}
            routeToHospital={d.routeToHospitalGeometry?.coordinates ?? null}
            otherHospitals={allHospitals
              .filter((h) => h.name !== d.hospital.name)
              .map((h) => ({
                lat: h.latitude,
                lon: h.longitude,
                label: h.name,
                detail: `Beds ${h.resources?.generalBedsAvailable ?? 0} · ICU ${h.resources?.icuBedsAvailable ?? 0}`,
              }))}
          />
          <p className="text-xs text-slate-500 mt-2">ETAs are route-based estimates (OSRM), not live traffic.</p>
        </div>
      )}
    </div>
  );
}
