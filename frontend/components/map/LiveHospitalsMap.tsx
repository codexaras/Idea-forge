"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Circle, Polyline, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { isClinicGrade } from "@/lib/nearby";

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

function fmtMin(m: number): string {
  const v = Math.max(1, Math.round(m));
  return v >= 60 ? `${Math.floor(v / 60)} hr ${v % 60} min` : `${v} min`;
}

function careLabel(cl: NearbyHospital["care_level"]) {
  return cl === "ADVANCED" ? "Advanced care" : cl === "BASIC" ? "Basic clinic" : "General hospital";
}

/** Frames the race: before routes exist, zoom close on the incident; once the
 *  candidate routes are in, fit incident + all hospital endpoints snugly. */
function FitRace({ coords, routes }: { coords: [number, number] | null; routes: { path: [number, number][] }[] }) {
  const map = useMap();
  const keyRef = useRef("");
  useEffect(() => {
    if (!coords) return;
    if (routes.length === 0) {
      const key = `c:${coords[0].toFixed(3)},${coords[1].toFixed(3)}`;
      if (keyRef.current !== key) {
        keyRef.current = key;
        map.flyTo(coords, 15, { duration: 0.8 });
      }
      return;
    }
    const ends = routes.map((r) => r.path[r.path.length - 1]).filter(Boolean);
    const key = "r:" + ends.map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(";");
    if (keyRef.current === key) return;
    keyRef.current = key;
    map.fitBounds(L.latLngBounds([coords, ...ends]).pad(0.22), { maxZoom: 15, animate: true });
  }, [coords, routes, map]);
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
          suitable: h.available && h.care_level !== "BASIC" && !isClinicGrade(h.name),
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
            <><span className="w-1.5 h-1.5 rounded-full bg-secondary inline-block" />Fastest suitable · {best.name.split(" ").slice(0, 3).join(" ")} · <span className="num">{fmtMin(best.durationMin)}</span></>
          ) : coords ? (
            <>{hospitals.length} hospitals · {source === "manual" ? "manual pin" : "live GPS"}</>
          ) : (
            <>Waiting for location…</>
          )}
        </span>
      </div>

      <div className="grid grid-cols-12 gap-3 items-stretch">
      <div className="col-span-12 lg:col-span-8 rounded-xl overflow-hidden hairline">
        <MapContainer center={center} zoom={coords ? 13 : 5} style={{ height: 400, width: "100%" }} scrollWheelZoom zoomControl={false}>
          <TileLayer attribution="&copy; OpenStreetMap &copy; CARTO" url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" />
          <FitRace coords={coords ? [coords.lat, coords.lon] : null} routes={routes} />
          <ClickPicker onPick={onPick} />

          {/* candidate + winning routes */}
          {routes.map((r) => {
            const isBest = phase === "done" && r.id === bestId;
            const rejected = phase === "done" && r.id !== bestId;
            const pts = r.path.slice(0, r.shown);
            if (pts.length < 2) return null;
            return isBest ? (
              <span key={r.id}>
                <Polyline positions={r.path} pathOptions={{ color: "#0c9f6e", weight: 11, opacity: 0.16 }} />
                <Polyline positions={r.path} pathOptions={{ color: "#0c9f6e", weight: 4.5, opacity: 0.95 }}>
                  <Tooltip permanent direction="top" className="route-eta-tip">{`${fmtMin(r.durationMin)} — selected`}</Tooltip>
                </Polyline>
              </span>
            ) : (
              <Polyline
                key={r.id}
                positions={pts}
                pathOptions={{
                  color: rejected ? "#9aa7b8" : "#e8443c",
                  weight: rejected ? 2 : 3,
                  opacity: rejected ? 0.3 : 0.75,
                  dashArray: "6 8",
                }}
              />
            );
          })}

          {coords && (
            <>
              <Circle center={[coords.lat, coords.lon]} radius={300} pathOptions={{ color: "#e8443c", fillOpacity: 0.12 }} />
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
                Treats: {h.specializations.length ? h.specializations.join(" · ") : "general emergency care only"}<br />
                <i style={{ fontSize: 10 }}>{h.services_source === "live" ? "✓ from live map data" : h.care_level === "ADVANCED" ? "ER capability — facility class" : "no declared specialties"}</i><br />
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

      {/* LIVE DECISION PANEL — the agent compares ETAs here, judges watch it choose */}
      <div className="col-span-12 lg:col-span-4 glass-panel hairline rounded-xl overflow-hidden flex flex-col" style={{ minHeight: 400 }}>
        <div className="px-3.5 py-3 border-b border-white/10 flex items-center justify-between">
          <span className="panel-title" style={{ color: "#d3e4fe" }}>
            <span className="material-symbols-outlined">alt_route</span>Dispatch Decision
          </span>
          {phase === "done" ? (
            <span className="text-[10px] uppercase tracking-widest font-bold text-secondary">Selected</span>
          ) : phase !== "idle" ? (
            <span className="text-[10px] uppercase tracking-widest font-bold text-error animate-pulse">Comparing ETAs</span>
          ) : null}
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {routes.length === 0 && (
            <p className="p-4 text-body-sm text-on-surface-variant">{coords ? "Calculating routes to the nearest hospitals…" : "Set a location to compare hospitals."}</p>
          )}
          {[...routes]
            .sort((a, b) => a.durationMin - b.durationMin)
            .map((r) => {
              const h = hospitals.find((x) => x.id === r.id);
              const isBest = phase === "done" && r.id === bestId;
              const rejected = phase === "done" && r.id !== bestId;
              return (
                <div key={r.id} className={`px-3.5 py-3 transition-all ${isBest ? "bg-secondary/10 border-l-4 border-secondary" : rejected ? "opacity-45 border-l-4 border-transparent" : "border-l-4 border-transparent"}`}>
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-body-sm leading-snug truncate">{r.name}</p>
                      <p className="text-[10px] uppercase tracking-widest text-on-surface-variant/70 mt-0.5">
                        {h ? careLabel(h.care_level) : ""}{h && !h.available ? " · full" : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={`num text-[22px] leading-6 font-bold ${isBest ? "text-secondary" : rejected ? "text-on-surface-variant" : "text-tertiary"}`}>
                        {Math.max(1, Math.round(r.durationMin))}
                      </p>
                      <p className="text-[9px] uppercase tracking-widest text-on-surface-variant/60">min ETA</p>
                    </div>
                  </div>
                  {h && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {(h.specializations.length ? h.specializations : ["general"]).slice(0, 4).map((s) => (
                        <span key={s} className={`text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded ${h.primary_specialties?.includes(s) ? "bg-secondary/15 text-secondary" : "bg-white/5 text-on-surface-variant"}`}>{s}</span>
                      ))}
                      <span className="text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded bg-white/5 text-on-surface-variant num">{h.general_beds_available} beds · {h.icu_beds_available} ICU</span>
                    </div>
                  )}
                  {isBest && (
                    <p className="text-[10px] uppercase tracking-[0.14em] font-bold text-secondary mt-1.5 flex items-center gap-1">
                      <span className="material-symbols-outlined" style={{ fontSize: 13 }}>check_circle</span>
                      Fastest suitable — selected
                    </p>
                  )}
                  {rejected && (
                    <p className="text-[10px] uppercase tracking-[0.14em] text-on-surface-variant/60 mt-1.5">
                      {!r.suitable ? "Unsuitable / at capacity" : "Slower ETA"}
                    </p>
                  )}
                </div>
              );
            })}
        </div>
      </div>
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

    </div>
  );
}