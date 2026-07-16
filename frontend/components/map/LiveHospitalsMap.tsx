"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Circle, Polyline, Tooltip, useMap, useMapEvents } from "react-leaflet";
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
  phone?: string;
  phone_source?: "live" | "simulated";
  primary_specialties?: string[];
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

interface CandidateRoute {
  id: string;
  name: string;
  path: [number, number][]; // [lat, lon]
  shown: number;
  durationMin: number;
  suitable: boolean;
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

async function fetchRoute(from: { lat: number; lon: number }, to: { lat: number; lon: number }): Promise<{ path: [number, number][]; durationMin: number }> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const data = await res.json();
    if (data.code === "Ok" && data.routes?.[0]) {
      return {
        path: (data.routes[0].geometry.coordinates as [number, number][]).map(([lo, la]) => [la, lo]),
        durationMin: Math.round((data.routes[0].duration / 60) * 10) / 10,
      };
    }
  } catch { /* fall through */ }
  const dx = to.lat - from.lat, dy = to.lon - from.lon;
  const path: [number, number][] = Array.from({ length: 24 }, (_, i) => [from.lat + (dx * i) / 23, from.lon + (dy * i) / 23]);
  const km = Math.sqrt(dx * dx + dy * dy) * 111 * 1.4;
  return { path, durationMin: Math.max(2, Math.round((km / 40) * 600) / 10) };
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
  const [routes, setRoutes] = useState<CandidateRoute[]>([]);
  const [phase, setPhase] = useState<"idle" | "routing" | "drawing" | "done">("idle");
  const [bestId, setBestId] = useState<string | null>(null);
  const timersRef = useRef<ReturnType<typeof setInterval | typeof setTimeout>[]>([]);

  function clearTimers() {
    timersRef.current.forEach((t) => { clearInterval(t as never); clearTimeout(t as never); });
    timersRef.current = [];
  }

  // fetch hospitals when the incident location changes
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

  // ROUTE RACE: draw candidate routes to the nearest hospitals, then pick the winner
  useEffect(() => {
    clearTimers();
    setRoutes([]);
    setBestId(null);
    if (!coords || hospitals.length === 0) { setPhase("idle"); return; }
    let cancelled = false;
    setPhase("routing");

    const targets = [...hospitals]
      .sort((a, b) => (a.available === b.available ? a.distance_km - b.distance_km : a.available ? -1 : 1))
      .slice(0, 5);

    Promise.all(
      targets.map(async (h) => {
        const r = await fetchRoute(coords, { lat: h.latitude, lon: h.longitude });
        return {
          id: h.id,
          name: h.name,
          path: r.path,
          shown: 2,
          durationMin: r.durationMin,
          suitable: h.available && h.care_level !== "BASIC",
        } as CandidateRoute;
      })
    ).then((cand) => {
      if (cancelled) return;
      setRoutes(cand);
      setPhase("drawing");
      // progressive draw
      const drawer = setInterval(() => {
        setRoutes((cur) => {
          const next = cur.map((r) => ({ ...r, shown: Math.min(r.path.length, r.shown + Math.max(2, Math.ceil(r.path.length / 36))) }));
          if (next.every((r) => r.shown >= r.path.length)) {
            clearInterval(drawer);
            const chooser = setTimeout(() => {
              const pool = next.filter((r) => r.suitable);
              const winner = (pool.length ? pool : next).reduce((a, b) => (a.durationMin <= b.durationMin ? a : b));
              setBestId(winner.id);
              setPhase("done");
            }, 650);
            timersRef.current.push(chooser);
          }
          return next;
        });
      }, 70);
      timersRef.current.push(drawer);
    });
    return () => { cancelled = true; clearTimers(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hospitals, coords?.lat, coords?.lon]);

  const center: [number, number] = coords ? [coords.lat, coords.lon] : [20.59, 78.96];
  const nearest = hospitals.slice(0, 3);
  const best = routes.find((r) => r.id === bestId);

  return (
    <div className="grid gap-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="panel-title" style={{ color: "#d3e4fe" }}><span className="material-symbols-outlined">my_location</span>Incident &amp; nearby hospitals</h2>
        <span className="text-[10px] uppercase tracking-[0.14em] font-semibold text-on-surface-variant flex items-center gap-2">
          {loading ? (
            <>Scanning hospitals…</>
          ) : phase === "routing" || phase === "drawing" ? (
            <><span className="w-1.5 h-1.5 rounded-full bg-error animate-pulse inline-block" />Evaluating {routes.length || "…"} routes</>
          ) : phase === "done" && best ? (
            <><span className="w-1.5 h-1.5 rounded-full bg-secondary inline-block" />Fastest suitable · {best.name.split(" ").slice(0, 3).join(" ")} · <span className="num">{best.durationMin}′</span></>
          ) : coords ? (
            <>{hospitals.length} hospitals · {source === "manual" ? "manual pin" : "live GPS"}</>
          ) : (
            <>Waiting for location…</>
          )}
        </span>
      </div>

      <div className="rounded-xl overflow-hidden hairline">
        <MapContainer center={center} zoom={coords ? 13 : 5} style={{ height: 360, width: "100%" }} scrollWheelZoom zoomControl={false}>
          <TileLayer attribution="&copy; OpenStreetMap &copy; CARTO" url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" />
          <FlyTo coords={coords ? [coords.lat, coords.lon] : null} />
          <ClickPicker onPick={onPick} />

          {/* candidate + winning routes */}
          {routes.map((r) => {
            const isBest = phase === "done" && r.id === bestId;
            const rejected = phase === "done" && r.id !== bestId;
            const pts = r.path.slice(0, r.shown);
            if (pts.length < 2) return null;
            return isBest ? (
              <span key={r.id}>
                <Polyline positions={r.path} pathOptions={{ color: "#4edea3", weight: 10, opacity: 0.18 }} />
                <Polyline positions={r.path} pathOptions={{ color: "#4edea3", weight: 4, opacity: 0.95 }}>
                  <Tooltip permanent direction="top" className="route-eta-tip">{`${r.durationMin} min — selected`}</Tooltip>
                </Polyline>
              </span>
            ) : (
              <Polyline
                key={r.id}
                positions={pts}
                pathOptions={{
                  color: rejected ? "#5b6b80" : "#ff5451",
                  weight: rejected ? 2 : 3,
                  opacity: rejected ? 0.3 : 0.75,
                  dashArray: "6 8",
                }}
              />
            );
          })}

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
            <Marker key={h.id} position={[h.latitude, h.longitude]} icon={pin("local_hospital", phase === "done" && h.id === bestId ? "hospital" : h.available ? "open" : "full", !(phase === "done" && h.id === bestId))}>
              <Popup>
                <b>{h.name}</b> — {h.available ? "ACCEPTING" : "FULL"}<br />
                <b>{careLabel(h.care_level)}</b><br />
                Treats: {h.specializations.length ? h.specializations.join(" · ") : "general emergencies"} ({h.services_source === "live" ? "verified live data" : "estimated"})<br />
                {h.phone && (<>
                  ☎ <a href={`tel:${h.phone}`}><b>{h.phone}</b></a>{h.phone_source === "simulated" ? " (unverified)" : ""}<br />
                </>)}
                Beds {h.general_beds_available} · ICU {h.icu_beds_available} · Vent {h.ventilators_available}<br />
                <b>{h.distance_km} km away</b>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      <div className="flex items-center justify-between flex-wrap gap-2 -mt-1">
        {onPick && (
          <p className="text-[10px] uppercase tracking-[0.14em] text-on-surface-variant/60">
            Tap the map or drag the pin to set the incident location
          </p>
        )}
        <p className="text-[10px] uppercase tracking-[0.14em] text-on-surface-variant/60 flex items-center gap-3">
          <span className="flex items-center gap-1"><span className="inline-block w-4 h-0.5 bg-error/70" style={{ borderRadius: 2 }} />candidate</span>
          <span className="flex items-center gap-1"><span className="inline-block w-4 h-1 bg-secondary" style={{ borderRadius: 2 }} />selected route</span>
        </p>
      </div>

      {nearest.length > 0 && (
        <div className="grid sm:grid-cols-3 gap-3">
          {nearest.map((h, i) => (
            <div key={h.id} className={`glass-card rounded-lg p-3 text-body-sm border ${h.available ? "border-secondary/20" : "border-white/5 opacity-60"}`}>
              <p className="font-display font-semibold truncate">{i + 1}. {h.name}</p>
              <p className="text-[10px] uppercase tracking-widest text-on-surface-variant/70">{careLabel(h.care_level)} · {h.services_source === "live" ? "live data" : "estimated"}</p>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {(h.specializations.length ? h.specializations : ["general"]).slice(0, 4).map((s) => (
                  <span key={s} className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded ${h.primary_specialties?.includes(s) ? "bg-secondary/15 text-secondary" : "bg-white/5 text-on-surface-variant"}`}>
                    {s}
                  </span>
                ))}
              </div>
              <p className="text-on-surface-variant text-label-md mt-1.5 num">
                {h.distance_km} km · Beds {h.general_beds_available} · ICU {h.icu_beds_available}
              </p>
              {h.phone && (
                <a href={`tel:${h.phone}`} className="text-label-md text-secondary font-bold num">☎ {h.phone}</a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
