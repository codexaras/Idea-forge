import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fetchNearbyHospitals, haversineKm } from "@/lib/nearby";

export const dynamic = "force-dynamic";

/**
 * Hospital redirects an incoming case (with a reason). The dispatch optimiser
 * immediately selects the next best hospital — the incident is never dropped.
 */
export async function POST(req: Request) {
  let body: { emergencyId?: string; reason?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.emergencyId || !body.reason) {
    return NextResponse.json({ error: "emergencyId and reason required" }, { status: 400 });
  }

  const emergency = await prisma.emergencyRequest.findUnique({
    where: { id: body.emergencyId },
    include: { dispatch: { include: { hospital: true, ambulance: true } } },
  });
  if (!emergency?.dispatch || emergency.latitude == null || emergency.longitude == null) {
    return NextResponse.json({ error: "Dispatch not found" }, { status: 404 });
  }
  const rejectedName = emergency.dispatch.hospital.name;

  // Re-run hospital selection excluding the redirecting hospital
  const nearby = (await fetchNearbyHospitals(emergency.latitude, emergency.longitude))
    .filter((h) => h.name !== rejectedName && h.care_level !== "BASIC");
  const candidates = nearby.filter((h) => h.available);
  const pick = (candidates.length ? candidates : nearby).sort((a, b) => a.distance_km - b.distance_km)[0];
  if (!pick) return NextResponse.json({ error: "No alternative hospital found" }, { status: 409 });

  const newHospital = await prisma.hospital.create({
    data: {
      name: pick.name,
      address: pick.address,
      latitude: pick.latitude,
      longitude: pick.longitude,
      resources: {
        create: {
          generalBedsAvailable: pick.general_beds_available,
          icuBedsAvailable: pick.icu_beds_available,
          ventilatorsAvailable: pick.ventilators_available,
          emergencyDoctors: pick.emergency_doctors,
          specializations: pick.specializations,
        },
      },
    },
  });

  const km = Math.round(haversineKm(emergency.latitude, emergency.longitude, pick.latitude, pick.longitude) * 1.4 * 10) / 10;
  const min = Math.max(2, Math.round((km / 40) * 60 * 10) / 10);

  await prisma.dispatch.update({
    where: { id: emergency.dispatch.id },
    data: {
      hospitalId: newHospital.id,
      patientToHospitalKm: km,
      patientToHospitalMin: min,
      routeToHospitalGeometry: {
        type: "LineString",
        coordinates: [[emergency.longitude, emergency.latitude], [pick.longitude, pick.latitude]],
      } as never,
    },
  });

  return NextResponse.json({
    ok: true,
    redirectedFrom: rejectedName,
    reason: body.reason,
    newHospital: { name: pick.name, address: pick.address, etaMin: min, distanceKm: km, specializations: pick.specializations },
  });
}
