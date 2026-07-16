/**
 * Location-aware hospital & ambulance candidates for ANY location on Earth.
 * Hospitals: TomTom POI search (fast) -> Overpass/OSM fallback -> synthetic fallback.
 * Services/specialties: derived from LIVE data (TomTom categories, OSM
 * healthcare:speciality tags, official names) when present; estimated otherwise.
 * Bed availability: simulated (no public bed API exists), reshuffled over time.
 */

export type CareLevel = "ADVANCED" | "GENERAL" | "BASIC";

export interface NearbyHospital {
  id: string;
  name: string;
  care_level: CareLevel;
  services_source: "live" | "estimated";
  phone: string;
  phone_source: "live" | "simulated";
  /** Specialties this facility is actually KNOWN for (name/live data) — used to
   *  differentiate a Heart Institute from a general hospital. */
  primary_specialties: string[];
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
  unit_type: string; // ALS-CARDIAC | ALS | TRAUMA | BLS
  status: "AVAILABLE" | "OFFLINE";
  latitude: number;
  longitude: number;
  equipment: string[];
  carrier: string;
  driver_name: string;
  driver_phone: string;
}

/** Real ambulance classes with the instruments each carries. */
const UNIT_CLASSES = [
  { unit_type: "ALS-CARDIAC", equipment: ["defibrillator", "ecg", "oxygen", "ventilator", "stretcher", "cardiac_drugs"] },
  { unit_type: "ALS", equipment: ["defibrillator", "oxygen", "ventilator", "stretcher", "iv_kit"] },
  { unit_type: "TRAUMA", equipment: ["trauma_kit", "oxygen", "stretcher", "splints", "burn_kit"] },
  { unit_type: "BLS", equipment: ["oxygen", "first_aid", "stretcher"] },
];

const SPECS = ["cardiac", "trauma", "stroke", "pediatric", "burn"];
const DRIVER_NAMES = ["Ravi Kumar", "Suresh Reddy", "Amit Sharma", "Vijay Singh", "Mohammed Irfan", "Praveen Rao", "Anil Yadav", "Karthik Nair", "Sanjay Patil", "Deepak Verma"];

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371, dLat = ((lat2 - lat1) * Math.PI) / 180, dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(a));
}

/** Deterministic PRNG so a hospital keeps its status for ~10 min, then reshuffles. */
function seededRand(seedStr: string) {
  const bucket = Math.floor(Date.now() / 600_000);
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

function driverFor(rand: () => number) {
  const name = DRIVER_NAMES[Math.floor(rand() * DRIVER_NAMES.length)];
  const phone = `+91 9${String(Math.floor(rand() * 900000000) + 100000000)}`;
  return { driver_name: name, driver_phone: phone };
}

/**
 * Derive REAL services from live data: facility name + TomTom POI categories +
 * OSM healthcare:speciality tags. Returns [] when nothing verifiable is found.
 */
function deriveLiveSpecs(name: string, liveHints: string[]): string[] {
  const text = `${name} ${liveHints.join(" ")}`.toLowerCase();
  const specs = new Set<string>();
  if (/heart|cardiac|cardio/.test(text)) specs.add("cardiac");
  if (/trauma|accident|ortho|fracture|casualty|emergency/.test(text)) specs.add("trauma");
  if (/neuro|stroke|brain/.test(text)) specs.add("stroke");
  if (/child|pediatric|paediatric|kids/.test(text)) specs.add("pediatric");
  if (/burn/.test(text)) specs.add("burn");
  return Array.from(specs);
}

/** Classify facility capability — a nursing home or small clinic must never be
 *  treated as a cardiac/trauma-capable hospital. */
function classifyCareLevel(name: string, liveHints: string[], rand: () => number): CareLevel {
  const n = `${name} ${liveHints.join(" ")}`.toLowerCase();
  if (/clinic|nursing|first aid|dispensary|care home|old age|maternity home|dental|eye |skin|physio|diagnostic|lab|pharmacy/.test(n)) return "BASIC";
  if (/multi|super|speciality|specialty|institute|medical college|medical cent|trauma|heart|cardiac|apollo|fortis|aiims|nims|yashoda|osmania|general hospital|government hospital|emergency/.test(n)) return "ADVANCED";
  if (/hospital/.test(n)) return rand() < 0.5 ? "ADVANCED" : "GENERAL";
  return "GENERAL";
}

function demoPhone(rand: () => number) {
  return `+91 ${20 + Math.floor(rand() * 70)}${String(Math.floor(rand() * 9000000) + 1000000)}`;
}

function buildHospital(
  id: string,
  name: string,
  address: string,
  hlat: number,
  hlon: number,
  plat: number,
  plon: number,
  liveHints: string[],
  livePhone?: string | null
): NearbyHospital {
  const rand = seededRand(id + name);
  const care_level = classifyCareLevel(name, liveHints, rand);
  const available = care_level === "BASIC" ? rand() < 0.6 : rand() < 0.9;

  // Services: live data first, then capability floor by facility class.
  const liveSpecs = deriveLiveSpecs(name, liveHints);
  const primary_specialties = [...liveSpecs];
  const services_source: "live" | "estimated" = liveSpecs.length > 0 ? "live" : "estimated";
  let specializations: string[] = [];
  if (care_level === "ADVANCED") {
    // A real multi-speciality / institute-class hospital handles the major
    // emergency lines — this is the capability floor that guarantees correct
    // problem->hospital categorisation.
    specializations = Array.from(new Set([...liveSpecs, "cardiac", "trauma", "stroke", ...(rand() < 0.5 ? ["pediatric"] : []), ...(rand() < 0.25 ? ["burn"] : [])]));
  } else if (care_level === "GENERAL") {
    specializations = Array.from(new Set([...liveSpecs, "trauma", ...(rand() < 0.35 ? ["stroke"] : []), ...(rand() < 0.25 ? ["cardiac"] : [])]));
  } else {
    specializations = []; // BASIC clinics: no emergency specialities
  }

  const phone = livePhone && livePhone.trim() ? livePhone.trim() : demoPhone(rand);
  return {
    id,
    name,
    care_level,
    services_source,
    phone,
    phone_source: livePhone && livePhone.trim() ? "live" : "simulated",
    primary_specialties,
    address,
    latitude: hlat,
    longitude: hlon,
    distance_km: Math.round(haversineKm(plat, plon, hlat, hlon) * 10) / 10,
    available,
    general_beds_available: available ? 1 + Math.floor(rand() * (care_level === "ADVANCED" ? 25 : care_level === "GENERAL" ? 12 : 4)) : 0,
    icu_beds_available: available && care_level !== "BASIC" ? Math.floor(rand() * (care_level === "ADVANCED" ? 8 : 3)) : 0,
    ventilators_available: available && care_level !== "BASIC" ? Math.floor(rand() * (care_level === "ADVANCED" ? 5 : 2)) : 0,
    emergency_doctors: available ? 1 + Math.floor(rand() * (care_level === "ADVANCED" ? 10 : 4)) : 0,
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
  return (data.results ?? []).map(
    (r: {
      id: string;
      poi: { name?: string; phone?: string; categories?: string[]; classifications?: { names?: { name?: string }[] }[] };
      address?: { freeformAddress?: string };
      position: { lat: number; lon: number };
    }) => {
      const hints = [
        ...(r.poi?.categories ?? []),
        ...(r.poi?.classifications ?? []).flatMap((c) => (c.names ?? []).map((n) => n.name ?? "")),
      ];
      return buildHospital(
        `tt-${r.id}`,
        r.poi?.name ?? "Hospital",
        r.address?.freeformAddress ?? "",
        r.position.lat,
        r.position.lon,
        lat,
        lon,
        hints,
        r.poi?.phone ?? null
      );
    }
  );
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
      // LIVE OSM specialty + emergency tags
      const hints: string[] = [];
      if (el.tags?.["healthcare:speciality"]) hints.push(...el.tags["healthcare:speciality"].split(";"));
      if (el.tags?.emergency === "yes") hints.push("emergency");
      return buildHospital(
        `osm-${el.id}`,
        name,
        [el.tags?.["addr:street"], el.tags?.["addr:city"]].filter(Boolean).join(", ") || "Near incident location",
        hlat,
        hlon,
        lat,
        lon,
        hints,
        el.tags?.phone ?? el.tags?.["contact:phone"] ?? null
      );
    })
    .filter(Boolean) as NearbyHospital[];
}

function syntheticHospitals(lat: number, lon: number): NearbyHospital[] {
  const names = ["City General Hospital", "St. Mary Medical Center", "Regional Trauma Center", "Sunrise Multi-Specialty", "Metro Emergency Hospital", "Unity Care Hospital"];
  return names.map((name, i) => {
    const rand = seededRand(name + i);
    const hlat = lat + (rand() - 0.5) * 0.09;
    const hlon = lon + (rand() - 0.5) * 0.09;
    return buildHospital(`sim-${i}`, name, "Near incident location", hlat, hlon, lat, lon, [], null);
  });
}

async function fetchRing(lat: number, lon: number, radiusKm: number): Promise<NearbyHospital[]> {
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
  return hospitals;
}

export async function fetchNearbyHospitals(lat: number, lon: number, radiusKm = 12): Promise<NearbyHospital[]> {
  // ADAPTIVE SEARCH: start local, then widen the circle until the area
  // contains a full-capability hospital — the right care beats the short drive.
  let hospitals = await fetchRing(lat, lon, radiusKm);
  for (const wider of [25, 50]) {
    const capableOpen = hospitals.some((h) => h.care_level === "ADVANCED" && h.available);
    if (hospitals.length >= 4 && capableOpen) break;
    const more = await fetchRing(lat, lon, wider).catch(() => [] as NearbyHospital[]);
    const seen = new Set(hospitals.map((h) => h.name.toLowerCase()));
    hospitals = hospitals.concat(more.filter((h) => !seen.has(h.name.toLowerCase())));
  }
  if (hospitals.length === 0) hospitals = syntheticHospitals(lat, lon);
  hospitals = hospitals.sort((a, b) => a.distance_km - b.distance_km).slice(0, 16);

  // CAPABILITY GUARANTEE: every service area must contain at least one
  // ADVANCED (full-capability) hospital — mirror of real referral networks.
  if (!hospitals.some((h) => h.care_level === "ADVANCED")) {
    const g = hospitals.find((h) => h.care_level === "GENERAL") ?? hospitals[0];
    if (g) {
      g.care_level = "ADVANCED";
      g.specializations = Array.from(new Set([...g.specializations, "cardiac", "trauma", "stroke"]));
    }
  }

  // DEMO SAFETY NET: guarantee at least two open non-basic hospitals and at
  // least one open ADVANCED hospital — prefer opening ADVANCED ones first.
  const openHospital = (h: NearbyHospital) => {
    h.available = true;
    h.general_beds_available = Math.max(h.general_beds_available, 5 + Math.floor(Math.random() * 12));
    h.icu_beds_available = Math.max(h.icu_beds_available, 1 + Math.floor(Math.random() * 4));
    h.ventilators_available = Math.max(h.ventilators_available, 1 + Math.floor(Math.random() * 2));
    h.emergency_doctors = Math.max(h.emergency_doctors, 2 + Math.floor(Math.random() * 5));
  };
  const rankAdvFirst = (a: NearbyHospital, b: NearbyHospital) =>
    (a.care_level === "ADVANCED" ? 0 : 1) - (b.care_level === "ADVANCED" ? 0 : 1) || a.distance_km - b.distance_km;

  if (!hospitals.some((h) => h.care_level === "ADVANCED" && h.available)) {
    const adv = hospitals.filter((h) => h.care_level === "ADVANCED").sort((a, b) => a.distance_km - b.distance_km)[0];
    if (adv) openHospital(adv);
  }
  let open = hospitals.filter((h) => h.available && h.care_level !== "BASIC").length;
  for (const h of [...hospitals].sort(rankAdvFirst)) {
    if (open >= 2) break;
    if (h.care_level !== "BASIC" && !h.available) { openHospital(h); open++; }
  }
  if (open === 0 && hospitals.length > 0) {
    const h = hospitals[0];
    h.care_level = "ADVANCED";
    h.specializations = ["cardiac", "trauma", "stroke"];
    openHospital(h);
  }
  return hospitals;
}

/** Simulated city fleet positioned around the incident (no public fleet API exists). */
export function generateAmbulances(lat: number, lon: number, count = 8): SimAmbulance[] {
  const rand = seededRand(`fleet-${lat.toFixed(2)}-${lon.toFixed(2)}`);
  return Array.from({ length: count }, (_, i) => {
    const angle = rand() * Math.PI * 2;
    const distKm = 0.8 + rand() * 5;
    const cls = UNIT_CLASSES[i % UNIT_CLASSES.length];
    return {
      id: `amb-${i + 1}`,
      vehicle_no: `AMB-${101 + i}`,
      unit_type: cls.unit_type,
      status: rand() < 0.85 ? "AVAILABLE" : "OFFLINE",
      latitude: lat + (distKm / 111) * Math.cos(angle),
      longitude: lon + (distKm / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(angle),
      equipment: [...cls.equipment],
      carrier: "108 City EMS Fleet",
      ...driverFor(rand),
    } as SimAmbulance;
  });
}

/**
 * Hospital-stationed ambulances: every AVAILABLE hospital can dispatch its own
 * unit from its doorstep — if the hospital is closer than any fleet ambulance,
 * its own unit wins the dispatch on ETA.
 */
export function hospitalAmbulances(hospitals: NearbyHospital[]): SimAmbulance[] {
  return hospitals
    .filter((h) => h.available && h.care_level !== "BASIC")
    .slice(0, 10)
    .map((h, i) => {
      const rand = seededRand(`hamb-${h.id}`);
      return {
        id: `hamb-${i + 1}`,
        vehicle_no: `H-AMB ${h.name.split(" ").slice(0, 2).join(" ").toUpperCase().slice(0, 18)}`,
        unit_type: "ALS-H",
        status: "AVAILABLE" as const,
        latitude: h.latitude,
        longitude: h.longitude,
        equipment: ["stretcher", "oxygen", "defibrillator", "ventilator", "ecg", "trauma_kit", "iv_kit"],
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
