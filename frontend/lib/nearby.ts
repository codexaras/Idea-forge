/**
 * Location-aware hospital & ambulance candidates for ANY location on Earth.
 * Hospitals: TomTom POI search (fast) -> Overpass/OSM fallback -> synthetic fallback.
 * Availability/beds: simulated per demo requirements (no public bed API exists),
 * re-randomized over time so every demo run looks alive.
 */

export interface NearbyHospital {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  distance_km: number;
  available: boolean;
  general_beds_available: number;
  icu_beds_available: number;
  ventilators_available: number;
  emergency_doctors: number;
  specializations: string[];
}

export interface SimAmbulance {
  id: string;
  vehicle_no: string;
  status: "AVAILABLE" | "OFFLINE";
  latitude: number;
  longitude: number;
  equipment: string[];
  carrier: string;
  driver_name: string;
  driver_phone: string;
}

const DRIVER_NAMES = ["Ravi Kumar", "Suresh Reddy", "Amit Sharma", "Vijay Singh", "Mohammed Irfan", "Praveen Rao", "Anil Yadav", "Karthik Nair", "Sanjay Patil", "Deepak Verma"];

function driverFor(rand: () => number) {
  const name = DRIVER_NAMES[Math.floor(rand() * DRIVER_NAMES.length)];
  const phone = `+91 9${String(Math.floor(rand() * 900000000) + 100000000)}`;
  return { driver_name: name, driver_phone: phone };
}

const SPECS = ["cardiac", "trauma", "stroke", "pediatric", "burn"];

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371, dLat = ((lat2 - lat1) * Math.PI) / 180, dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

/** Deterministic PRNG so a hospital keeps its status for ~10 min, then reshuffles. */
function seededRand(seedStr: string) {
  const bucket = Math.floor(Date.now() / 600_000); // 10-minute buckets
  let h = 2166136261 ^ bucket;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function simulateResources(id: string, name: string): Omit<NearbyHospital, "id" | "name" | "address" | "latitude" | "longitude" | "distance_km"> {
  const rand = seededRand(id + name);
  const available = rand() < 0.75;
  const specializations = SPECS.filter(() => rand() < 0.45);
  if (specializations.length === 0) specializations.push(SPECS[Math.floor(rand() * SPECS.length)]);
  return {
    available,
    general_beds_available: available ? 1 + Math.floor(rand() * 20) : 0,
    icu_beds_available: available ? Math.floor(rand() * 6) : 0,
    ventilators_available: available ? Math.floor(rand() * 4) : 0,
    emergency_doctors: available ? 1 + Math.floor(rand() * 8) : 0,
    specializations,
  };
}

async function tomtomHospitals(lat: number, lon: number, radiusM: number): Promise<NearbyHospital[]> {
  const key = process.env.TOMTOM_API_KEY;
  if (!key) return [];
  const url =
    `https://api.tomtom.com/search/2/categorySearch/hospital.json` +
    `?lat=${lat}&lon=${lon}&radius=${radiusM}&limit=15&key=${key}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!res.ok) throw new Error(`tomtom ${res.status}`);
  const data = await res.json();
  return (data.results ?? []).map((r: { id: string; poi: { name?: string }; address?: { freeformAddress?: string }; position: { lat: number; lon: number } }) => ({
    id: `tt-${r.id}`,
    name: r.poi?.name ?? "Hospital",
    address: r.address?.freeformAddress ?? "",
    latitude: r.position.lat,
    longitude: r.position.lon,
    distance_km: Math.round(haversineKm(lat, lon, r.position.lat, r.position.lon) * 10) / 10,
    ...simulateResources(`tt-${r.id}`, r.poi?.name ?? "h"),
  }));
}

async function overpassHospitals(lat: number, lon: number, radiusM: number): Promise<NearbyHospital[]> {
  const query = `[out:json][timeout:8];(node["amenity"="hospital"](around:${radiusM},${lat},${lon});way["amenity"="hospital"](around:${radiusM},${lat},${lon}););out center 25;`;
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    body: `data=${encodeURIComponent(query)}`,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(9000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`overpass ${res.status}`);
  const data = await res.json();
  return (data.elements ?? [])
    .map((el: { id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }) => {
      const hlat = el.lat ?? el.center?.lat;
      const hlon = el.lon ?? el.center?.lon;
      if (hlat == null || hlon == null) return null;
      const name = el.tags?.name ?? el.tags?.["name:en"] ?? "Community Hospital";
      const id = `osm-${el.id}`;
      return {
        id,
        name,
        address: [el.tags?.["addr:street"], el.tags?.["addr:city"]].filter(Boolean).join(", ") || "Near incident location",
        latitude: hlat,
        longitude: hlon,
        distance_km: Math.round(haversineKm(lat, lon, hlat, hlon) * 10) / 10,
        ...simulateResources(id, name),
      };
    })
    .filter(Boolean) as NearbyHospital[];
}

function syntheticHospitals(lat: number, lon: number): NearbyHospital[] {
  const names = ["City General Hospital", "St. Mary Medical Center", "Regional Trauma Center", "Sunrise Multi-Specialty", "Metro Emergency Hospital", "Unity Care Hospital"];
  return names.map((name, i) => {
    const rand = seededRand(name + i);
    const dLat = (rand() - 0.5) * 0.09, dLon = (rand() - 0.5) * 0.09;
    const hlat = lat + dLat, hlon = lon + dLon;
    return {
      id: `sim-${i}`,
      name,
      address: "Near incident location",
      latitude: hlat,
      longitude: hlon,
      distance_km: Math.round(haversineKm(lat, lon, hlat, hlon) * 10) / 10,
      ...simulateResources(`sim-${i}`, name),
    };
  });
}

export async function fetchNearbyHospitals(lat: number, lon: number, radiusKm = 12): Promise<NearbyHospital[]> {
  const radiusM = radiusKm * 1000;
  let hospitals: NearbyHospital[] = [];
  try {
    hospitals = await tomtomHospitals(lat, lon, radiusM);
  } catch { /* fall through */ }
  if (hospitals.length < 3) {
    try {
      const osm = await overpassHospitals(lat, lon, radiusM);
      const seen = new Set(hospitals.map((h) => h.name.toLowerCase()));
      hospitals = hospitals.concat(osm.filter((h) => !seen.has(h.name.toLowerCase())));
    } catch { /* fall through */ }
  }
  if (hospitals.length === 0) hospitals = syntheticHospitals(lat, lon);
  return hospitals.sort((a, b) => a.distance_km - b.distance_km).slice(0, 12);
}

/** Simulated ambulance fleet positioned around the incident (no public fleet API exists). */
export function generateAmbulances(lat: number, lon: number, count = 7): SimAmbulance[] {
  const rand = seededRand(`fleet-${lat.toFixed(2)}-${lon.toFixed(2)}`);
  const eq = ["oxygen", "defibrillator", "ventilator", "stretcher", "first_aid"];
  return Array.from({ length: count }, (_, i) => {
    const angle = rand() * Math.PI * 2;
    const distKm = 0.8 + rand() * 5;
    return {
      id: `amb-${i + 1}`,
      vehicle_no: `AMB-${101 + i}`,
      status: rand() < 0.8 ? "AVAILABLE" : "OFFLINE",
      latitude: lat + (distKm / 111) * Math.cos(angle),
      longitude: lon + (distKm / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(angle),
      equipment: ["stretcher", ...eq.filter(() => rand() < 0.5)],
      carrier: "108 City EMS Fleet",
      ...driverFor(rand),
    } as SimAmbulance;
  });
}

/**
 * Hospital-stationed ambulances: every AVAILABLE hospital can dispatch its own
 * unit from its doorstep. These compete on ETA with the city fleet — if the
 * hospital is closer than any fleet ambulance, its own unit wins the dispatch.
 */
export function hospitalAmbulances(hospitals: NearbyHospital[]): SimAmbulance[] {
  return hospitals
    .filter((h) => h.available)
    .slice(0, 10)
    .map((h, i) => {
      const rand = seededRand(`hamb-${h.id}`);
      return {
        id: `hamb-${i + 1}`,
        vehicle_no: `H-AMB ${h.name.split(" ").slice(0, 2).join(" ").toUpperCase().slice(0, 18)}`,
        status: "AVAILABLE" as const,
        latitude: h.latitude,
        longitude: h.longitude,
        equipment: ["stretcher", "oxygen", "defibrillator", "ventilator"],
        carrier: `${h.name} Ambulance Service`,
        ...driverFor(rand),
      };
    });
}

/** Geocode an address via Nominatim (used only when no GPS coords). */
export async function geocodeAddress(address: string): Promise<{ lat: number; lon: number } | null> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address)}&format=json&limit=1`,
      { headers: { "User-Agent": "AAIPS1-hackathon-demo/1.0" }, signal: AbortSignal.timeout(8000), cache: "no-store" }
    );
    const results = await res.json();
    if (!results?.length) return null;
    return { lat: parseFloat(results[0].lat), lon: parseFloat(results[0].lon) };
  } catch {
    return null;
  }
}
