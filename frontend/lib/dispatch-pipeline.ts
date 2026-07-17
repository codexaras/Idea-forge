import { prisma } from "@/lib/prisma";
import { callDispatchService, DispatchResult } from "@/lib/ai-service";
import { fetchNearbyHospitals, generateAmbulances, hospitalAmbulances, geocodeAddress, isClinicGrade, NearbyHospital } from "@/lib/nearby";
import { fetchRoadRoute } from "@/lib/route";

export interface PipelineOutcome {
  status: "DISPATCHED" | "FAILED";
  failureReason?: string | null;
  result?: DispatchResult;
}

import { haversineKm, SimAmbulance } from "@/lib/nearby";

/**
 * GUARANTEED ASSIGNMENT: local rule-based dispatcher used when the AI service
 * is unreachable or returns no assignment. A patient is never left without a
 * hospital and an ambulance.
 */
async function localAutoAssign(
  symptoms: string,
  age: number,
  lat: number,
  lon: number,
  hospitals: NearbyHospital[],
  ambulances: SimAmbulance[]
): Promise<DispatchResult> {
  const text = symptoms.toLowerCase();
  let severity = "MEDIUM";
  if (/unconscious|not breathing|no pulse|cardiac arrest|severe bleeding|choking|seizure|stroke|unresponsive/.test(text)) severity = "CRITICAL";
  else if (/chest|heart|attack|breath|saans|dard|accident|crash|fracture|bleeding|burn|overdose|poison/.test(text)) severity = "HIGH";
  else if (/fever|vomit|pain|dizzy|faint|allergic|cut|sprain/.test(text)) severity = "MEDIUM";
  else severity = "LOW";
  if ((age >= 65 || age <= 5) && severity === "HIGH") severity = "CRITICAL";

  let category = "General medical emergency";
  const needed: string[] = ["general_bed"];
  if (/heart|chest|cardiac|attack/.test(text)) { category = "Possible cardiac emergency"; needed.splice(0, 1, "icu_bed", "cardiac"); }
  else if (/stroke|slurred/.test(text)) { category = "Possible stroke"; needed.splice(0, 1, "icu_bed", "stroke"); }
  else if (/breath|choking|saans/.test(text)) { category = "Respiratory emergency"; needed.splice(0, 1, "icu_bed", "ventilator"); }
  else if (/accident|crash|fracture|bleeding/.test(text)) { category = "Trauma / injury"; needed.push("trauma"); }
  else if (/burn/.test(text)) { category = "Burn injury"; needed.push("burn"); }

  // Hospital: capable+open -> open -> nearest non-basic (capacity override) -> nearest
  // Name-level guard: a clinic-named place is never a full hospital, whatever
  // the data source claimed — same rule as the AI matching agent.
  const nonBasic = hospitals.filter((h) => h.care_level !== "BASIC" && !isClinicGrade(h.name));
  const pool = nonBasic.length ? nonBasic : hospitals;
  const specNeeds = needed.filter((n) => ["cardiac", "stroke", "trauma", "burn", "pediatric"].includes(n));
  const capableOpen = pool.filter((h) => h.available && specNeeds.every((s) => h.specializations.includes(s)));
  const open = pool.filter((h) => h.available);
  const hList = capableOpen.length ? capableOpen : open.length ? open : pool;
  const primaryHit = (h: NearbyHospital) => specNeeds.some((s) => h.primary_specialties.includes(s));
  const hospital = [...hList].sort(
    (a, b) =>
      (primaryHit(a) ? 0 : 1) - (primaryHit(b) ? 0 : 1) ||
      (a.care_level === "ADVANCED" ? 0 : 1) - (b.care_level === "ADVANCED" ? 0 : 1) ||
      a.distance_km - b.distance_km
  )[0];

  // Ambulance: equipment-matched for the issue, nearest first; multi-unit for mass casualty
  const needEq: string[] = [];
  if (needed.includes("cardiac") || needed.includes("icu_bed")) needEq.push("defibrillator", "oxygen");
  if (needed.includes("ventilator")) needEq.push("ventilator", "oxygen");
  if (needed.includes("trauma")) needEq.push("trauma_kit", "oxygen");
  if (needed.includes("burn")) needEq.push("burn_kit");
  const countMatch = /(\d+)\s*(patients|people|persons|log|injured|victims)/i.exec(text);
  const patientsCount = Math.max(1, Math.min(countMatch ? parseInt(countMatch[1], 10) : (/multiple (people|patients)|mass casualty|char log|kai log/i.test(text) ? 3 : 1), 4));

  const availAmb = ambulances.filter((a) => a.status === "AVAILABLE");
  const ambPool = availAmb.length ? availAmb : ambulances;
  const dist = (a: SimAmbulance) => haversineKm(lat, lon, a.latitude, a.longitude);
  const hasAll = (a: SimAmbulance) => needEq.every((e) => a.equipment.map((x) => x.toLowerCase()).includes(e));
  // PROXIMITY-FIRST: full equipment is worth at most ~4 km of extra driving —
  // never send a far unit when a nearby one exists. Same rule as the AI agent.
  const near = ambPool.filter((a) => dist(a) <= 12);
  const pool2 = near.length ? near : ambPool;
  const score = (a: SimAmbulance) => dist(a) + (hasAll(a) ? 0 : 4);
  const ranked = [...pool2].sort((a, b) => score(a) - score(b));
  const units = ranked.slice(0, Math.min(patientsCount, ranked.length));
  const ambulance = units[0];

  // Real road routes for both legs — identical logic to the AI path, so the
  // map never shows one kind of route "to go" and another "to come".
  const [legToPatient, legToHospital] = await Promise.all([
    fetchRoadRoute(ambulance.latitude, ambulance.longitude, lat, lon),
    fetchRoadRoute(lat, lon, hospital.latitude, hospital.longitude),
  ]);

  return {
    emergency_id: "",
    status: "DISPATCHED",
    severity,
    emergency_category: category,
    required_resources: needed,
    assessment_source: "local_rules",
    patient_latitude: lat,
    patient_longitude: lon,
    hospital: {
      id: hospital.id, name: hospital.name, address: hospital.address, phone: hospital.phone,
      latitude: hospital.latitude, longitude: hospital.longitude,
      general_beds_available: hospital.general_beds_available,
      icu_beds_available: hospital.icu_beds_available,
      ventilators_available: hospital.ventilators_available,
      emergency_doctors: hospital.emergency_doctors,
      specializations: hospital.specializations,
    },
    ambulance: {
      id: ambulance.id, vehicle_no: ambulance.vehicle_no, unit_type: ambulance.unit_type, status: ambulance.status,
      latitude: ambulance.latitude, longitude: ambulance.longitude,
      equipment: ambulance.equipment, carrier: ambulance.carrier,
      driver_name: ambulance.driver_name, driver_phone: ambulance.driver_phone,
    },
    additional_units: units.slice(1).map((u) => ({
      id: u.id, vehicle_no: u.vehicle_no, unit_type: u.unit_type, status: u.status,
      latitude: u.latitude, longitude: u.longitude, equipment: u.equipment,
      carrier: u.carrier, driver_name: u.driver_name, driver_phone: u.driver_phone,
    })),
    patients_count: patientsCount,
    needed_equipment: needEq,
    route_to_patient: legToPatient,
    route_to_hospital: legToHospital,
  } as DispatchResult;
}

/**
 * Autonomous dispatch for a stored emergency — works at ANY location.
 * Candidates come from live POI data around the incident, not a fixed city.
 */
export async function runDispatchPipeline(
  emergencyId: string,
  prefetchedHospitals?: NearbyHospital[]
): Promise<PipelineOutcome> {
  const emergency = await prisma.emergencyRequest.findUniqueOrThrow({ where: { id: emergencyId } });

  let lat = emergency.latitude, lon = emergency.longitude;
  if (lat == null || lon == null) {
    const geo = await geocodeAddress(emergency.address);
    if (!geo) {
      await prisma.emergencyRequest.update({ where: { id: emergency.id }, data: { status: "FAILED" } });
      return { status: "FAILED", failureReason: "Could not resolve the emergency location" };
    }
    lat = geo.lat; lon = geo.lon;
    await prisma.emergencyRequest.update({ where: { id: emergency.id }, data: { latitude: lat, longitude: lon } });
  }

  const hospitals = prefetchedHospitals ?? (await fetchNearbyHospitals(lat, lon));
  // Candidates = city fleet + each hospital's own ambulance. Lowest ETA wins.
  const ambulances = [...generateAmbulances(lat, lon), ...hospitalAmbulances(hospitals)];

  let result: DispatchResult | null = null;
  try {
    result = await callDispatchService({
    emergency_id: emergency.id,
    patient_name: emergency.patientName,
    phone: emergency.phone,
    age: emergency.age,
    symptoms: emergency.symptoms,
    existing_conditions: emergency.existingConditions,
    address: emergency.address,
    latitude: lat,
    longitude: lon,
    hospitals: hospitals.map((h) => ({
        id: h.id,
        name: h.name,
        address: h.address,
        care_level: h.care_level,
        available: h.available,
        phone: h.phone,
        primary_specialties: h.primary_specialties,
        latitude: h.latitude,
        longitude: h.longitude,
        general_beds_available: h.general_beds_available,
        icu_beds_available: h.icu_beds_available,
        ventilators_available: h.ventilators_available,
        emergency_doctors: h.emergency_doctors,
        specializations: h.specializations,
      })),
    ambulances: ambulances.map((a) => ({
      id: a.id,
      vehicle_no: a.vehicle_no,
      unit_type: a.unit_type,
      status: a.status,
      latitude: a.latitude,
      longitude: a.longitude,
      equipment: a.equipment,
      carrier: a.carrier,
      driver_name: a.driver_name,
      driver_phone: a.driver_phone,
    })),
    });
  } catch (err) {
    console.error("AI service unreachable — using local auto-assign:", err);
    result = null;
  }

  // GUARANTEED ASSIGNMENT: if the AI service failed or returned no assignment,
  // the local dispatcher assigns hospital + ambulance deterministically.
  if (!result || result.status !== "DISPATCHED" || !result.hospital || !result.ambulance) {
    console.warn("Falling back to local auto-assign for", emergency.id);
    result = {
      ...(await localAutoAssign(emergency.symptoms, emergency.age, lat, lon, hospitals, ambulances)),
      emergency_id: emergency.id,
    };
  }

  const rh = result.hospital as Record<string, unknown>;
  const ra = result.ambulance as Record<string, unknown>;

  const hospitalPhone = (rh.phone as string) || null;
  const hospital = await prisma.hospital.create({
    data: {
      name: String(rh.name),
      address: `${String(rh.address ?? "")}${hospitalPhone ? ` · Ph ${hospitalPhone}` : ""}`,
      latitude: Number(rh.latitude),
      longitude: Number(rh.longitude),
      resources: {
        create: {
          generalBedsAvailable: Number(rh.general_beds_available ?? 0),
          icuBedsAvailable: Number(rh.icu_beds_available ?? 0),
          ventilatorsAvailable: Number(rh.ventilators_available ?? 0),
          emergencyDoctors: Number(rh.emergency_doctors ?? 0),
          specializations: (rh.specializations as string[]) ?? [],
        },
      },
    },
  });
  const unitLabel = ra.unit_type ? `${String(ra.unit_type)} ${String(ra.vehicle_no)}` : String(ra.vehicle_no);
  const ambulance = await prisma.ambulance.upsert({
    where: { vehicleNo: `${unitLabel}-${emergency.id.slice(-4)}` },
    create: {
      vehicleNo: `${unitLabel}-${emergency.id.slice(-4)}`,
      status: "ASSIGNED",
      latitude: Number(ra.latitude),
      longitude: Number(ra.longitude),
      equipment: (ra.equipment as string[]) ?? [],
      carrier: (ra.carrier as string) ?? "108 City EMS Fleet",
      driverName: (ra.driver_name as string) ?? "On-duty paramedic",
      driverPhone: (ra.driver_phone as string) ?? null,
    },
    update: { status: "ASSIGNED" },
  });

  // MASS CASUALTY: extra units dispatched alongside the primary ambulance
  const extraUnits = (result.additional_units ?? []) as Record<string, unknown>[];
  let convoyNote = "";
  if (extraUnits.length > 0) {
    const names = extraUnits.map((u) => `${u.unit_type ?? ""} ${u.vehicle_no ?? ""}`.trim());
    convoyNote = `\n[MASS CASUALTY — ${result.patients_count ?? extraUnits.length + 1} patients · additional units dispatched: ${names.join(", ")}]`;
    for (const u of extraUnits) {
      await prisma.ambulance.upsert({
        where: { vehicleNo: `${String(u.vehicle_no)}-${emergency.id.slice(-4)}` },
        create: {
          vehicleNo: `${String(u.vehicle_no)}-${emergency.id.slice(-4)}`,
          status: "ASSIGNED",
          latitude: Number(u.latitude),
          longitude: Number(u.longitude),
          equipment: (u.equipment as string[]) ?? [],
          carrier: (u.carrier as string) ?? "108 City EMS Fleet",
          driverName: (u.driver_name as string) ?? "On-duty paramedic",
          driverPhone: (u.driver_phone as string) ?? null,
        },
        update: { status: "ASSIGNED" },
      }).catch(() => undefined);
    }
  }

  await prisma.$transaction([
    prisma.dispatch.create({
      data: {
        emergencyRequestId: emergency.id,
        ambulanceId: ambulance.id,
        hospitalId: hospital.id,
        ambulanceToPatientKm: result.route_to_patient?.distance_km ?? 0,
        ambulanceToPatientMin: result.route_to_patient?.duration_min ?? 0,
        patientToHospitalKm: result.route_to_hospital?.distance_km ?? 0,
        patientToHospitalMin: result.route_to_hospital?.duration_min ?? 0,
        routeToPatientGeometry: (result.route_to_patient?.geometry ?? undefined) as never,
        routeToHospitalGeometry: (result.route_to_hospital?.geometry ?? undefined) as never,
        status: "DISPATCHED",
      },
    }),
    prisma.emergencyRequest.update({
      where: { id: emergency.id },
      data: {
        status: "DISPATCHED",
        severity: (result.severity as never) ?? undefined,
        emergencyCategory: result.emergency_category ?? undefined,
        symptoms: convoyNote ? emergency.symptoms + convoyNote : undefined,
        latitude: result.patient_latitude ?? lat,
        longitude: result.patient_longitude ?? lon,
      },
    }),
  ]);

  return { status: "DISPATCHED", result };
}
