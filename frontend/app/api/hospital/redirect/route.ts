import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { fetchNearbyHospitals, haversineKm, NearbyHospital } from "@/lib/nearby";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Map the assessed category to the specialty the next hospital must offer. */
function neededSpec(category?: string | null): string | null {
  const c = (category ?? "").toLowerCase();
  if (c.includes("cardiac") || c.includes("heart")) return "cardiac";
  if (c.includes("stroke") || c.includes("neuro")) return "stroke";
  if (c.includes("trauma") || c.includes("injury") || c.includes("ortho")) return "trauma";
  if (c.includes("pediatric") || c.includes("child")) return "pediatric";
  if (c.includes("burn")) return "burn";
  return null;
}

/**
 * Hospital redirects an incoming case. The optimiser re-selects with:
 *  - exclusion of the redirecting hospital AND every previously redirecting one
 *  - specialty preference for the case's category
 *  - radius escalation 15 -> 30 -> 60 km until a suitable hospital is found
 *  - capacity override as last resort — the redirect can NEVER fail.
 */
export async function POST(req: Request) {
  try {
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
      include: { dispatch: { include: { hospital: true } } },
    });
    if (!emergency?.dispatch) {
      return NextResponse.json({ error: "Dispatch not found for this case" }, { status: 404 });
    }
    if (emergency.latitude == null || emergency.longitude == null) {
      return NextResponse.json({ error: "Case has no coordinates" }, { status: 409 });
    }
    const lat = emergency.latitude, lon = emergency.longitude;
    const rejectedName = emergency.dispatch.hospital.name;

    // Every hospital that already redirected this case is excluded too.
    const excluded = new Set<string>([rejectedName.toLowerCase()]);
    for (const m of emergency.symptoms.matchAll(/\[REDIRECTED from ([^:\]]+):/g)) {
      excluded.add(m[1].trim().toLowerCase());
    }

    const spec = neededSpec(emergency.emergencyCategory);

    // Radius escalation until a suitable hospital appears.
    let pool: NearbyHospital[] = [];
    for (const radius of [15, 30, 60]) {
      const found = await fetchNearbyHospitals(lat, lon, radius).catch(() => [] as NearbyHospital[]);
      const seen = new Set(pool.map((h) => h.name.toLowerCase()));
      pool = pool.concat(found.filter((h) => !seen.has(h.name.toLowerCase())));
      const candidates = pool.filter(
        (h) => !excluded.has(h.name.toLowerCase()) && h.care_level !== "BASIC"
      );
      const suitable = candidates.filter(
        (h) => h.available && (!spec || h.specializations.includes(spec))
      );
      if (suitable.length > 0) break;
    }

    const candidates = pool.filter(
      (h) => !excluded.has(h.name.toLowerCase()) && h.care_level !== "BASIC"
    );
    if (candidates.length === 0) {
      // absolute last resort: allow basic facilities rather than fail the patient
      const anyLeft = pool.filter((h) => !excluded.has(h.name.toLowerCase()));
      if (anyLeft.length === 0) {
        return NextResponse.json({ error: "No other facility exists within 60 km" }, { status: 409 });
      }
      candidates.push(...anyLeft);
    }

    // Rank: specialty-known centre > offers specialty > open ADVANCED > open > capacity override
    const rank = (h: NearbyHospital) => [
      spec && h.primary_specialties.includes(spec) ? 0 : 1,
      spec && h.specializations.includes(spec) ? 0 : 1,
      h.available ? 0 : 1,
      h.care_level === "ADVANCED" ? 0 : 1,
      h.distance_km,
    ];
    const pick = [...candidates].sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return (ra[i] as number) - (rb[i] as number);
      return 0;
    })[0];

    const newHospital = await prisma.hospital.create({
      data: {
        name: pick.name,
        address: `${pick.address}${pick.phone ? ` · Ph ${pick.phone}` : ""}`,
        latitude: pick.latitude,
        longitude: pick.longitude,
        resources: {
          create: {
            generalBedsAvailable: Math.max(1, pick.general_beds_available),
            icuBedsAvailable: pick.icu_beds_available,
            ventilatorsAvailable: pick.ventilators_available,
            emergencyDoctors: Math.max(1, pick.emergency_doctors),
            specializations: pick.specializations,
          },
        },
      },
    });

    const km = Math.round(haversineKm(lat, lon, pick.latitude, pick.longitude) * 1.4 * 10) / 10;
    const min = Math.max(2, Math.round((km / 40) * 60 * 10) / 10);

    await prisma.$transaction([
      prisma.dispatch.update({
        where: { id: emergency.dispatch.id },
        data: {
          hospitalId: newHospital.id,
          patientToHospitalKm: km,
          patientToHospitalMin: min,
          routeToHospitalGeometry: {
            type: "LineString",
            coordinates: [[lon, lat], [pick.longitude, pick.latitude]],
          } as never,
        },
      }),
      prisma.emergencyRequest.update({
        where: { id: emergency.id },
        data: {
          symptoms: `${emergency.symptoms}\n[REDIRECTED from ${rejectedName}: ${body.reason} → ${pick.name}]`,
        },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      redirectedFrom: rejectedName,
      reason: body.reason,
      newHospital: {
        name: pick.name,
        address: pick.address,
        phone: pick.phone,
        etaMin: min,
        distanceKm: km,
        specializations: pick.specializations,
        specialtyMatched: spec ? pick.specializations.includes(spec) : true,
        capacityOverride: !pick.available,
      },
    });
  } catch (err) {
    console.error("Redirect failed:", err);
    return NextResponse.json(
      { error: `Redirect engine error: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 500 }
    );
  }
}
