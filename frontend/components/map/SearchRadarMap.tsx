"use client";

/**
 * Ride-app style dispatch search: REAL map centred on the caller, a breathing
 * blue search bubble (expanding/contracting like Uber/Rapido), and the actual
 * simulated ambulance fleet the dispatcher is considering, live on the map.
 */
import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Circle } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { generateAmbulances } from "@/lib/nearby";

const TILES = "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";

function youIcon() {
  return L.divIcon({
    className: "",
    html: `<div class="you-pulse"><i></i><i style="animation-delay:.6s"></i><span></span></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function ambIcon() {
  return L.divIcon({
    className: "",
    html: `<div class="map-pin map-pin--ambulance map-pin--dot"><span class="material-symbols-outlined">ambulance</span></div>`,
    iconSize: [26, 31],
    iconAnchor: [13, 31],
  });
}

export default function SearchRadarMap({ lat, lon }: { lat: number; lon: number }) {
  // The very same simulated fleet the dispatcher evaluates (deterministic seed)
  const ambulances = useMemo(
    () => generateAmbulances(lat, lon).filter((a) => a.status === "AVAILABLE"),
    [lat, lon]
  );

  // Breathing search bubble: radius expands and contracts continuously
  const [radius, setRadius] = useState(350);
  useEffect(() => {
    let t = 0;
    const id = setInterval(() => {
      t += 0.055;
      setRadius(700 + Math.sin(t) * 420);
    }, 50);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={[lat, lon]}
        zoom={14}
        zoomControl={false}
        attributionControl={false}
        dragging={false}
        scrollWheelZoom={false}
        doubleClickZoom={false}
        touchZoom={false}
        keyboard={false}
        className="h-full w-full"
      >
        <TileLayer url={TILES} />
        <Circle
          center={[lat, lon]}
          radius={radius}
          pathOptions={{ color: "#2f6fed", weight: 1.5, opacity: 0.5, fillColor: "#2f6fed", fillOpacity: 0.12 }}
        />
        <Circle
          center={[lat, lon]}
          radius={radius * 0.55}
          pathOptions={{ weight: 0, fillColor: "#2f6fed", fillOpacity: 0.1 }}
        />
        <Marker position={[lat, lon]} icon={youIcon()} zIndexOffset={500} />
        {ambulances.map((a) => (
          <Marker key={a.id} position={[a.latitude, a.longitude]} icon={ambIcon()} />
        ))}
      </MapContainer>
      <style>{`
        .you-pulse{position:relative;width:18px;height:18px}
        .you-pulse span{position:absolute;inset:0;border-radius:50%;background:#2f6fed;border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.35);z-index:2;display:block}
        .you-pulse i{position:absolute;left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(47,111,237,.35);animation:youPing 2s ease-out infinite;display:block}
        @keyframes youPing{0%{transform:scale(1);opacity:.85}100%{transform:scale(8);opacity:0}}
      `}</style>
    </div>
  );
}
