"use client";

import { useEffect, useRef } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

/** Auto-frame the incident on load: fits patient + ambulance origin + hospital
 *  so nobody has to zoom manually. Refits only if the endpoints change (a new
 *  case / redirect) — never while the ambulance is merely moving. */
function FitOnLoad({ points }: { points: [number, number][] }) {
  const map = useMap();
  const doneRef = useRef("");
  useEffect(() => {
    if (points.length < 2) return;
    const key = points.map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(";");
    if (doneRef.current === key) return;
    doneRef.current = key;
    map.fitBounds(L.latLngBounds(points).pad(0.25), { maxZoom: 15, animate: true });
  }, [map, points]);
  return null;
}

function pin(glyph: string, variant: string) {
  return L.divIcon({
    className: "",
    html: `<div class="map-pin map-pin--${variant}"><span class="material-symbols-outlined">${glyph}</span></div>`,
    iconSize: [38, 44],
    iconAnchor: [19, 44],
    popupAnchor: [0, -46],
  });
}

/** Premium ambulance marker: gradient card, white ring, soft shadow, pointer. */
function ambulancePin() {
  return L.divIcon({
    className: "",
    html: `<div style="filter:drop-shadow(0 5px 10px rgba(180,30,20,.45));width:48px;">
      <div style="width:48px;height:48px;border-radius:15px;background:linear-gradient(135deg,#ff7a6e 0%,#e53935 55%,#c62828 100%);border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;">
        <span class="material-symbols-outlined" style="color:#fff;font-size:28px;font-variation-settings:'FILL' 1;">ambulance</span>
      </div>
      <div style="width:13px;height:13px;background:#c62828;border-right:2.5px solid #fff;border-bottom:2.5px solid #fff;transform:rotate(45deg);margin:-8px auto 0;border-radius:0 0 3px 0;"></div>
    </div>`,
    iconSize: [48, 58],
    iconAnchor: [24, 58],
    popupAnchor: [0, -60],
  });
}

/** Google-Maps style route: white casing underneath + bold coloured core.
 *  The ACTIVE leg is loud; the other leg fades to a thin plan line. */
function RouteLine({ coords, color, active, dashed }: { coords?: [number, number][] | null; color: string; active: boolean; dashed?: boolean }) {
  const pos = toLatLng(coords);
  if (pos.length < 2) return null;
  return (
    <>
      <Polyline positions={pos} pathOptions={{ color: "#ffffff", weight: active ? 11 : 6, opacity: active ? 0.95 : 0.4, lineCap: "round", lineJoin: "round" }} />
      <Polyline positions={pos} pathOptions={{ color, weight: active ? 6.5 : 3, opacity: active ? 1 : 0.55, dashArray: dashed ? "2 12" : undefined, lineCap: "round", lineJoin: "round" }} />
    </>
  );
}

export interface MapProps {
  patient?: { lat: number; lon: number; label: string } | null;
  ambulance?: {
    lat: number; lon: number; label: string;
    status?: string; carrier?: string | null; driverName?: string | null; driverPhone?: string | null;
  } | null;
  hospital?: { lat: number; lon: number; label: string } | null;
  routeToPatient?: [number, number][] | null; // GeoJSON [lon, lat] pairs
  routeToHospital?: [number, number][] | null;
  otherHospitals?: { lat: number; lon: number; label: string; detail?: string }[];
  fullHeight?: boolean;
  /** current simulation phase — controls which route leg is highlighted */
  phase?: "to_patient" | "at_patient" | "to_hospital" | "done";
}

function toLatLng(coords?: [number, number][] | null): [number, number][] {
  return (coords ?? []).map(([lon, lat]) => [lat, lon]);
}

export default function EmergencyMap({ patient, ambulance, hospital, routeToPatient, routeToHospital, otherHospitals, fullHeight, phase }: MapProps) {
  const ph = phase ?? "to_patient";
  const points: [number, number][] = [];
  if (patient) points.push([patient.lat, patient.lon]);
  if (ambulance) points.push([ambulance.lat, ambulance.lon]);
  if (hospital) points.push([hospital.lat, hospital.lon]);
  const center: [number, number] = points.length
    ? [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length]
    : [20.59, 78.96];

  // Stable framing points: patient, hospital, ambulance ORIGIN (route start) —
  // not the live position, so the view doesn't refit while the unit drives.
  const fitPoints: [number, number][] = [];
  if (patient) fitPoints.push([patient.lat, patient.lon]);
  if (hospital) fitPoints.push([hospital.lat, hospital.lon]);
  const rp = toLatLng(routeToPatient);
  if (rp.length) fitPoints.push(rp[0]);
  else if (ambulance) fitPoints.push([ambulance.lat, ambulance.lon]);

  return (
    <MapContainer
      center={center}
      zoom={14}
      style={{ height: fullHeight ? "100%" : 420, width: "100%", borderRadius: fullHeight ? 0 : 12 }}
      scrollWheelZoom
    >
      <FitOnLoad points={fitPoints} />
      <TileLayer attribution="&copy; OpenStreetMap &copy; CARTO" url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" />
      {/* Leg 1 (ambulance → patient): shown only until pickup, then removed */}
      {(ph === "to_patient" || ph === "at_patient") && (
        <RouteLine coords={routeToPatient} color="#f4511e" active />
      )}
      {/* Leg 2 (patient → hospital): faint dotted plan first, bold when active */}
      <RouteLine
        coords={routeToHospital}
        color="#0c9f6e"
        active={ph === "to_hospital"}
        dashed={ph === "to_patient" || ph === "at_patient"}
      />
      {(otherHospitals ?? []).map((h, i) => (
        <Marker key={i} position={[h.lat, h.lon]} icon={pin("add", "dot map-pin--full")}>
          <Popup>
            {h.label}
            {h.detail ? <><br /><span style={{ fontSize: 11 }}>{h.detail}</span></> : null}
            <br /><i style={{ fontSize: 11 }}>Not selected for this emergency</i>
          </Popup>
        </Marker>
      ))}
      {patient && (
        <Marker position={[patient.lat, patient.lon]} icon={pin("personal_injury", "patient")}>
          <Popup>Patient — {patient.label}</Popup>
        </Marker>
      )}
      {ambulance && (
        <Marker position={[ambulance.lat, ambulance.lon]} icon={ambulancePin()} zIndexOffset={600}>
          <Popup>
            <b>{ambulance.label}</b>
            {ambulance.status ? <><br />Status: <b>{ambulance.status}</b></> : null}
            {ambulance.carrier ? <><br />{ambulance.carrier}</> : null}
            {ambulance.driverName ? <><br />Driver: {ambulance.driverName}</> : null}
            {ambulance.driverPhone ? <><br /><a href={`tel:${ambulance.driverPhone}`}>{ambulance.driverPhone}</a></> : null}
          </Popup>
        </Marker>
      )}
      {hospital && (
        <Marker position={[hospital.lat, hospital.lon]} icon={pin("local_hospital", "hospital")}>
          <Popup>Destination — {hospital.label}</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}
