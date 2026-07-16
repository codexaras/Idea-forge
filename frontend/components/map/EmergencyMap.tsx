"use client";

import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const MARKER_BASE =
  "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img";
const SHADOW =
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png";

function icon(color: "red" | "blue" | "green" | "grey") {
  return new L.Icon({
    iconUrl: `${MARKER_BASE}/marker-icon-2x-${color}.png`,
    shadowUrl: SHADOW,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41],
  });
}

export interface MapProps {
  patient?: { lat: number; lon: number; label: string } | null;
  ambulance?: { lat: number; lon: number; label: string } | null;
  hospital?: { lat: number; lon: number; label: string } | null;
  routeToPatient?: [number, number][] | null; // GeoJSON [lon, lat] pairs
  routeToHospital?: [number, number][] | null;
  otherHospitals?: { lat: number; lon: number; label: string; detail?: string }[];
}

function toLatLng(coords?: [number, number][] | null): [number, number][] {
  return (coords ?? []).map(([lon, lat]) => [lat, lon]);
}

export default function EmergencyMap({ patient, ambulance, hospital, routeToPatient, routeToHospital, otherHospitals }: MapProps) {
  const points: [number, number][] = [];
  if (patient) points.push([patient.lat, patient.lon]);
  if (ambulance) points.push([ambulance.lat, ambulance.lon]);
  if (hospital) points.push([hospital.lat, hospital.lon]);
  const center: [number, number] = points.length
    ? [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length]
    : [17.42, 78.45];

  const bounds = points.length >= 2 ? L.latLngBounds(points).pad(0.2) : undefined;
  const tileUrl =
    process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  return (
    <MapContainer
      center={center}
      zoom={12}
      bounds={bounds}
      style={{ height: 420, width: "100%", borderRadius: 12 }}
      scrollWheelZoom
    >
      <TileLayer attribution='&copy; OpenStreetMap contributors' url={tileUrl} />
      {routeToPatient && (
        <Polyline positions={toLatLng(routeToPatient)} pathOptions={{ color: "#f97316", weight: 5 }} />
      )}
      {routeToHospital && (
        <Polyline positions={toLatLng(routeToHospital)} pathOptions={{ color: "#3b82f6", weight: 5, dashArray: "8 8" }} />
      )}
      {patient && (
        <Marker position={[patient.lat, patient.lon]} icon={icon("red")}>
          <Popup>🧑 Patient — {patient.label}</Popup>
        </Marker>
      )}
      {ambulance && (
        <Marker position={[ambulance.lat, ambulance.lon]} icon={icon("green")}>
          <Popup>🚑 Ambulance — {ambulance.label}</Popup>
        </Marker>
      )}
      {(otherHospitals ?? []).map((h, i) => (
        <Marker key={i} position={[h.lat, h.lon]} icon={icon("grey")} opacity={0.7}>
          <Popup>🏥 {h.label}{h.detail ? <><br /><span style={{ fontSize: 11 }}>{h.detail}</span></> : null}<br /><i style={{ fontSize: 11 }}>Not selected for this emergency</i></Popup>
        </Marker>
      ))}
      {hospital && (
        <Marker position={[hospital.lat, hospital.lon]} icon={icon("blue")}>
          <Popup>🏥 Hospital — {hospital.label}</Popup>
        </Marker>
      )}
    </MapContainer>
  );
}
