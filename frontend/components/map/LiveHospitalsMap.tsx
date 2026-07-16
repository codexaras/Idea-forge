"use client";

import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function pin(glyph: string, variant: string, small = false) {
  return L.divIcon({
    className: "",
    html: `<div class="map-pin ${small ? "map-pin--dot" : ""} map-pin--${variant}"><span class="material-symbols-outlined">${glyph}</span></div>`,
    iconSize: small ? [26, 31] : [38, 44],
    iconAnchor: small ? [13, 31] : [19, 44],
    popupAnchor: [0, small ? -33 : -46],
  });
}

export interface NearbyHospital {
  id: string;
  name: string;
  care_level: "ADVANCED" | "GENERAL" | "BASIC";
  services_source: "live" | "estimated";
  address: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  available: boolean;
  general_beds_available: number;
  icu_beds_available: number;
  ventilators_available: number;
  specializations: string[];
}

function careLabel(cl: NearbyHospital["care_level"]) {
  return cl === "ADVANCED" ? "Advanced care" : cl === "BASIC" ? "Basic clinic" : "General hospital";
}

function FlyTo({ coords }: { coords: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (coords) map.flyTo(coords, Math.max(map.getZoom(), 13), { duration: 0.8 });
  }, [coords, map]);
  return null;
}

function ClickPicker({ onPick }: { onPick?: (lat: number, lon: number) => void }) {
  useMapEvents({
    click(e) {
      onPick?.(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function LiveHospitalsMap({
  coords,
  source,
  onPick,
  onHospitals,
}: {
  coords: { lat: number; lon: number } | null;
  source?: "gps" | "manual";
  onPick?: (lat: number, lon: number) => void;
  onHospitals?: (hospitals: NearbyHospital[]) => void;
}) {
  const [hospitals, setHospitals] = useState<NearbyHospital[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!coords) return;
    setLoading(true);
    fetch(`/api/hospitals/nearby?lat=${coords.lat}&lon=${coords.lon}`)
      .then((r) => r.json())
      .then((h: NearbyHospital[]) => {
        setHospitals(h);
        onHospitals?.(h);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords?.lat, coords?.lon]);

  const center: [number, number] = coords ? [coords.lat, coords.lon] : [20.59, 78.96];
  const nearest = hospitals.slice(0, 3);

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="panel-title" style={{ color: "#d3e4fe" }}><span className="material-symbols-outlined">my_location</span>Incident &amp; nearby hospitals</h2>
        <span className="text-label-md uppercase text-on-surface-variant">
          {loading ? "Scanning hospitals…" : coords ? `${hospitals.length} hospitals found · ${source === "manual" ? "manual pin" : "live GPS"}` : "Waiting for location…"}
        </span>
      </div>
      <MapContainer center={center} zoom={coords ? 13 : 5} style={{ height: 340, width: "100%", borderRadius: 12 }} scrollWheelZoom>
        <TileLayer attribution="&copy; OpenStreetMap &copy; CARTO" url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" />
        <FlyTo coords={coords ? [coords.lat, coords.lon] : null} />
        <ClickPicker onPick={onPick} />
        {coords && (
          <>
            <Circle center={[coords.lat, coords.lon]} radius={300} pathOptions={{ color: "#ff5451", fillOpacity: 0.15 }} />
            <Marker
              position={[coords.lat, coords.lon]}
              icon={pin("person_pin_circle", source === "manual" ? "manual" : "patient")}
              draggable={!!onPick}
              eventHandlers={onPick ? { dragend: (e) => { const p = (e.target as L.Marker).getLatLng(); onPick(p.lat, p.lng); } } : undefined}
            >
              <Popup>Incident location {source === "manual" ? "(set manually — drag to adjust)" : "(your live GPS)"}</Popup>
            </Marker>
          </>
        )}
        {hospitals.map((h) => (
          <Marker key={h.id} position={[h.latitude, h.longitude]} icon={pin("local_hospital", h.available ? "open" : "full", true)}>
            <Popup>
              <b>{h.name}</b> — {h.available ? "ACCEPTING" : "FULL"}<br />
              <b>{careLabel(h.care_level)}</b><br />
              Beds {h.general_beds_available} · ICU {h.icu_beds_available} · Vent {h.ventilators_available}<br />
              <span style={{ fontSize: 11 }}>
                {h.specializations.length ? h.specializations.join(", ") : "no emergency specialties"}
                {" "}({h.services_source === "live" ? "✓ live data" : "estimated"})
              </span><br />
              <b>{h.distance_km} km away</b>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      {onPick && (
        <p className="text-label-md uppercase text-on-surface-variant/60">
          Incident elsewhere? Tap anywhere on the map (or drag the pin) to set the location.
        </p>
      )}
      {nearest.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-3">
          {nearest.map((h, i) => (
            <div key={h.id} className={`glass-card rounded-lg p-3 text-body-sm border ${h.available ? "border-secondary/20" : "border-white/5 opacity-60"}`}>
              <p className="font-bold truncate">{i + 1}. {h.name}</p>
              <p className="text-label-md uppercase text-on-surface-variant/70">{careLabel(h.care_level)}</p>
              <p className="text-on-surface-variant text-label-md mt-1">
                {h.distance_km} km · Beds {h.general_beds_available} · ICU {h.icu_beds_available}
              </p>
              <span className={`text-label-md font-bold uppercase ${h.available ? "text-secondary" : "text-error"}`}>
                {h.available ? "Available" : "Full"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
