/**
 * Server-side road routing used by EVERY dispatch path (AI result already
 * carries routes; the local fallback and redirects use this) so the map
 * always shows one consistent, real road route per leg.
 * Chain: TomTom live traffic -> OSRM road route -> straight line (last resort).
 */

export interface RoadRoute {
  distance_km: number;
  duration_min: number;
  geometry: { type: "LineString"; coordinates: [number, number][] };
  label: string;
}

function straight(fromLat: number, fromLon: number, toLat: number, toLon: number): RoadRoute {
  const R = 6371, dLat = ((toLat - fromLat) * Math.PI) / 180, dLon = ((toLon - fromLon) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((fromLat * Math.PI) / 180) * Math.cos((toLat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  const km = Math.round(R * 2 * Math.asin(Math.sqrt(a)) * 1.4 * 10) / 10;
  return {
    distance_km: km,
    duration_min: Math.max(2, Math.round((km / 40) * 600) / 10),
    geometry: { type: "LineString", coordinates: [[fromLon, fromLat], [toLon, toLat]] },
    label: "Straight-line estimate (routing unavailable)",
  };
}

export async function fetchRoadRoute(fromLat: number, fromLon: number, toLat: number, toLon: number): Promise<RoadRoute> {
  // 1) TomTom with live traffic
  const key = process.env.TOMTOM_API_KEY;
  if (key) {
    try {
      // FASTEST route guaranteed: ask for alternatives and pick the least ETA
      const url = `https://api.tomtom.com/routing/1/calculateRoute/${fromLat},${fromLon}:${toLat},${toLon}/json?key=${key}&traffic=true&travelMode=car&routeType=fastest&maxAlternatives=2`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const routes = (data.routes ?? []) as { summary: { travelTimeInSeconds: number; lengthInMeters: number }; legs: { points: { latitude: number; longitude: number }[] }[] }[];
        const route = routes.length
          ? routes.reduce((a, b) => (a.summary.travelTimeInSeconds <= b.summary.travelTimeInSeconds ? a : b))
          : undefined;
        if (route) {
          const coords: [number, number][] = route.legs.flatMap(
            (leg: { points: { latitude: number; longitude: number }[] }) =>
              leg.points.map((p) => [p.longitude, p.latitude] as [number, number])
          );
          return {
            distance_km: Math.round((route.summary.lengthInMeters / 1000) * 10) / 10,
            duration_min: Math.max(1, Math.round((route.summary.travelTimeInSeconds / 60) * 10) / 10),
            geometry: { type: "LineString", coordinates: coords },
            label: "Live traffic ETA (TomTom)",
          };
        }
      }
    } catch { /* next tier */ }
  }
  // 2) OSRM road route
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}?overview=full&geometries=geojson&alternatives=true`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const routes = (data.routes ?? []) as { duration: number; distance: number; geometry: { type: "LineString"; coordinates: [number, number][] } }[];
      const route = routes.length
        ? routes.reduce((a, b) => (a.duration <= b.duration ? a : b))
        : undefined;
      if (data.code === "Ok" && route) {
        return {
          distance_km: Math.round((route.distance / 1000) * 10) / 10,
          duration_min: Math.max(1, Math.round((route.duration / 60) * 10) / 10),
          geometry: route.geometry,
          label: "Estimated travel time (OSRM)",
        };
      }
    }
  } catch { /* last resort */ }
  // 3) straight line
  return straight(fromLat, fromLon, toLat, toLon);
}
