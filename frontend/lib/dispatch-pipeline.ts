import { prisma } from "@/lib/prisma";
import { callDispatchService, DispatchResult } from "@/lib/ai-service";
import { fetchNearbyHospitals, generateAmbulances, hospitalAmbulances, geocodeAddress, NearbyHospital } from "@/lib/nearby";

export interface PipelineOutcome {
  status: "DISPATCHED" | "FAILED";
  failureReason?: string | null;
  result?: DispatchResult;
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

  // Resolve coordinates first — everything is anchored to the incident location.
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
  // Candidates = city fleet + each hospital's own ambulance (stationed at the
  // hospital). The AI picks the lowest ETA to the patient, so whichever is
  // genuinely closer — fleet unit or hospital unit — gets dispatched.
  const ambulances = [...generateAmbulances(lat, lon), ...hospitalAmbulances(hospitals)];

  const result = await callDispatchService({
    emergency_id: emergency.id,
    patient_name: emergency.patientName,
    phone: emergency.phone,
    age: emergency.age,
    symptoms: emergency.symptoms,
    existing_conditions: emergency.existingConditions,
    address: emergency.address,
    latitude: lat,
    longitude: lon,
    hospitals: hospitals
      .filter((h) => h.available)
      .map((h) => ({
        id: h.id,
        name: h.name,
        address: h.address,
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
      status: a.status,
      latitude: a.latitude,
      longitude: a.longitude,
      equipment: a.equipment,
    })),
  });

  if (result.status !== "DISPATCHED" || !result.hospital || !result.ambulance) {
    await prisma.emergencyRequest.update({
      where: { id: emergency.id },
      data: {
        status: "FAILED",
        severity: (result.severity as never) ?? undefined,
        emergencyCategory: result.emergency_category ?? undefined,
      },
    });
    return { status: "FAILED", failureReason: result.failure_reason, result };
  }

  // Persist the chosen (dynamically discovered) hospital + ambulance so the
  // dispatch record has real DB relations.
  const rh = result.hospital as Record<string, unknown>;
  const ra = result.ambulance as Record<string, unknown>;

  const hospital = await prisma.hospital.create({
    data: {
      name: String(rh.name),
      address: String(rh.address ?? ""),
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
  const ambulance = await prisma.ambulance.upsert({
    where: { vehicleNo: `${String(ra.vehicle_no)}-${emergency.id.slice(-4)}` },
    create: {
      vehicleNo: `${String(ra.vehicle_no)}-${emergency.id.slice(-4)}`,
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
        latitude: result.patient_latitude ?? lat,
        longitude: result.patient_longitude ?? lon,
      },
    }),
  ]);

  return { status: "DISPATCHED", result };
}
