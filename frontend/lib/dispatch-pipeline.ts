import { prisma } from "@/lib/prisma";
import { callDispatchService, DispatchResult } from "@/lib/ai-service";

export interface PipelineOutcome {
  status: "DISPATCHED" | "FAILED";
  failureReason?: string | null;
  result?: DispatchResult;
}

/** Runs the autonomous dispatch flow for a stored emergency request. */
export async function runDispatchPipeline(emergencyId: string): Promise<PipelineOutcome> {
  const emergency = await prisma.emergencyRequest.findUniqueOrThrow({
    where: { id: emergencyId },
  });

  const [hospitals, ambulances] = await Promise.all([
    prisma.hospital.findMany({ include: { resources: true } }),
    prisma.ambulance.findMany({ where: { status: "AVAILABLE" } }),
  ]);

  const result = await callDispatchService({
    emergency_id: emergency.id,
    patient_name: emergency.patientName,
    phone: emergency.phone,
    age: emergency.age,
    symptoms: emergency.symptoms,
    existing_conditions: emergency.existingConditions,
    address: emergency.address,
    latitude: emergency.latitude,
    longitude: emergency.longitude,
    hospitals: hospitals.map((h) => ({
      id: h.id,
      name: h.name,
      address: h.address,
      latitude: h.latitude,
      longitude: h.longitude,
      general_beds_available: h.resources?.generalBedsAvailable ?? 0,
      icu_beds_available: h.resources?.icuBedsAvailable ?? 0,
      ventilators_available: h.resources?.ventilatorsAvailable ?? 0,
      emergency_doctors: h.resources?.emergencyDoctors ?? 0,
      specializations: h.resources?.specializations ?? [],
    })),
    ambulances: ambulances.map((a) => ({
      id: a.id,
      vehicle_no: a.vehicleNo,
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

  const hospitalId = result.hospital.id as string;
  const ambulanceId = result.ambulance.id as string;
  await prisma.$transaction([
    prisma.dispatch.create({
      data: {
        emergencyRequestId: emergency.id,
        ambulanceId,
        hospitalId,
        ambulanceToPatientKm: result.route_to_patient?.distance_km ?? 0,
        ambulanceToPatientMin: result.route_to_patient?.duration_min ?? 0,
        patientToHospitalKm: result.route_to_hospital?.distance_km ?? 0,
        patientToHospitalMin: result.route_to_hospital?.duration_min ?? 0,
        routeToPatientGeometry: (result.route_to_patient?.geometry ?? undefined) as never,
        routeToHospitalGeometry: (result.route_to_hospital?.geometry ?? undefined) as never,
        status: "DISPATCHED",
      },
    }),
    prisma.ambulance.update({ where: { id: ambulanceId }, data: { status: "ASSIGNED" } }),
    prisma.emergencyRequest.update({
      where: { id: emergency.id },
      data: {
        status: "DISPATCHED",
        severity: (result.severity as never) ?? undefined,
        emergencyCategory: result.emergency_category ?? undefined,
        latitude: result.patient_latitude ?? emergency.latitude,
        longitude: result.patient_longitude ?? emergency.longitude,
      },
    }),
  ]);

  return { status: "DISPATCHED", result };
}
