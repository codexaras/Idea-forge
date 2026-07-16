"use client";

import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Circle } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const MARKER_BASE =
  "https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img";
const SHADOW =
  "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png";

function icon(color: "red" | "blue" | "grey" | "green") {
  return new L.Icon({
    iconUrl: `${MARKER_BASE}/marker-icon-2x-${color}.png`,
    shadowUrl: SHADOW,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [1, -34],
    shadowSize: [41, 41],
  });
}

interface Hospital {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  resources?: {
    generalBedsAvailable: number;
    icuBedsAvailable: number;
    ventilatorsAvailable: number;
    specializations: string[];
  } | null;
}

function km(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371, dLat = ((lat2 - lat1) * Math.PI) / 180, dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

export default function LiveHospitalsMap() {
  const [pos, setPos] = useState<[number, number] | null>(null);
  const [denied, setDenied] = useState(false);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);

  useEffect(() => {
    navigator.geolocation?.getCurrentPosition(
      (p) => setPos([p.coords.latitude, p.coords.longitude]),
      () => setDenied(true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
    fetch("/api/hospitals").then((r) => r.json()).then(setHospitals).catch(() => undefined);
  }, []);

  const center: [number, number] = pos ?? (hospitals[0] ? [hospitals[0].latitude, hospitals[0].longitude] : [17.42, 78.45]);
  const nearest = pos
    ? [...hospitals]
        .map((h) => ({ ...h, dist: km(pos[0], pos[1], h.latitude, h.longitude) }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 3)
    : [];

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">📍 Your live location & nearby hospitals</h2>
        <span className="text-xs text-slate-500">
          {pos ? "GPS locked — shared with dispatch automatically" : denied ? "⚠ Enable location for fastest dispatch" : "Locating…"}
        </span>
      </div>
      <MapContainer key={pos ? "gps" : "default"} center={center} zoom={pos ? 13 : 11} style={{ height: 340, width: "100%", borderRadius: 12 }} scrollWheelZoom>
        <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {pos && (
          <>
            <Circle center={pos} radius={300} pathOptions={{ color: "#ef4444", fillOpacity: 0.15 }} />
            <Marker position={pos} icon={icon("red")}><Popup>🧑 You are here</Popup></Marker>
          </>
        )}
        {hospitals.map((h) => (
          <Marker key={h.id} position={[h.latitude, h.longitude]} icon={icon("blue")}>
            <Popup>
              🏥 <b>{h.name}</b><br />
              Beds {h.resources?.generalBedsAvailable ?? 0} · ICU {h.resources?.icuBedsAvailable ?? 0} · Vent {h.resources?.ventilatorsAvailable ?? 0}<br />
              <span style={{ fontSize: 11 }}>{h.resources?.specializations.join(", ")}</span>
              {pos && <><br /><b>{km(pos[0], pos[1], h.latitude, h.longitude).toFixed(1)} km away</b></>}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {nearest.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-3">
          {nearest.map((h, i) => (
            <div key={h.id} className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-sm">
              <p className="font-semibold">{i + 1}. {h.name}</p>
              <p className="text-slate-400 text-xs mt-1">{h.dist.toFixed(1)} km · Beds {h.resources?.generalBedsAvailable ?? 0} · ICU {h.resources?.icuBedsAvailable ?? 0}</p>
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-slate-600">The AI picks the best hospital for the specific problem — not just the closest one.</p>
    </div>
  );
}
