import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runDispatchPipeline } from "@/lib/dispatch-pipeline";
import { fetchNearbyHospitals } from "@/lib/nearby";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

interface VoiceIntake {
  patient_name: string;
  age?: number | null;
  symptoms: string;
  existing_conditions?: string | null;
  address?: string | null;
  phone?: string | null;
  detected_language: string;
  transcript?: string | null;
  for_self?: boolean;
  source: string;
}

export async function POST(req: Request) {
  let body: {
    audioBase64?: string;
    mimeType?: string;
    transcript?: string;
    latitude?: number | null;
    longitude?: number | null;
    profileId?: string | null;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.audioBase64 && !body.transcript) {
    return NextResponse.json({ error: "No audio or transcript provided" }, { status: 400 });
  }

  const hasCoords = body.latitude != null && body.longitude != null;

  // SPEED: run voice understanding and hospital discovery in PARALLEL.
  const intakePromise = fetch(`${AI_SERVICE_URL}/voice-intake`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audio_base64: body.audioBase64 ?? null,
      mime_type: body.mimeType ?? "audio/webm",
      transcript: body.transcript ?? null,
    }),
    cache: "no-store",
  }).then((r) => {
    if (!r.ok) throw new Error(`voice-intake ${r.status}`);
    return r.json() as Promise<VoiceIntake>;
  });
  const hospitalsPromise = hasCoords
    ? fetchNearbyHospitals(body.latitude as number, body.longitude as number).catch(() => undefined)
    : Promise.resolve(undefined);

  let intake: VoiceIntake;
  let hospitals: Awaited<typeof hospitalsPromise>;
  try {
    [intake, hospitals] = await Promise.all([intakePromise, hospitalsPromise]);
  } catch (err) {
    console.error("Voice intake failed:", err);
    return NextResponse.json({ error: "Voice service unavailable. Is the AI service running?" }, { status: 502 });
  }

  const address = intake.address || (hasCoords ? "Live GPS location from caller's device" : null);
  if (!address && !hasCoords) {
    return NextResponse.json({
      status: "NEED_LOCATION",
      intake,
      error: "Could not determine the emergency location. Enable location access or set the incident location on the map.",
    });
  }

  // PRIVACY RULE: saved medical records are attached ONLY when the caller is
  // reporting for THEMSELF (detected from their own words, any language).
  let recordsShared = false;
  let medicalSummary: string | null = null;
  let profile: { name: string; age: number; phone: string; bloodGroup: string | null; conditions: string | null; medications: string | null; allergies: string | null; emergencyContact: string | null } | null = null;
  if (body.profileId && intake.for_self) {
    profile = await prisma.patientProfile.findUnique({ where: { id: body.profileId } }).catch(() => null);
    if (profile) {
      recordsShared = true;
      medicalSummary = [
        `Blood group: ${profile.bloodGroup ?? "unknown"}`,
        profile.conditions ? `Conditions: ${profile.conditions}` : null,
        profile.medications ? `Medications: ${profile.medications}` : null,
        profile.allergies ? `Allergies: ${profile.allergies}` : null,
        profile.emergencyContact ? `Emergency contact: ${profile.emergencyContact}` : null,
      ].filter(Boolean).join(" · ");
    }
  }

  const emergency = await prisma.emergencyRequest.create({
    data: {
      patientName: (recordsShared && profile ? profile.name : null) || intake.patient_name || "Unknown (voice call)",
      phone: (recordsShared && profile ? profile.phone : null) || intake.phone || "not provided",
      age: (recordsShared && profile ? profile.age : null) ?? intake.age ?? 0, // 0 = unknown, never invented
      symptoms: intake.symptoms,
      existingConditions:
        [intake.existing_conditions, recordsShared && profile ? profile.conditions : null].filter(Boolean).join("; ") || null,
      profileId: body.profileId ?? null,
      recordsShared,
      medicalSummary,
      address: address ?? "Unknown",
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      status: "ASSESSING",
    },
  });

  try {
    const outcome = await runDispatchPipeline(emergency.id, hospitals);
    return NextResponse.json({
      emergencyId: emergency.id,
      status: outcome.status,
      failureReason: outcome.failureReason,
      intake: {
        detectedLanguage: intake.detected_language,
        transcript: intake.transcript,
        symptoms: intake.symptoms,
        forSelf: intake.for_self ?? false,
        recordsShared,
        source: intake.source,
      },
    });
  } catch (err) {
    console.error("Dispatch pipeline failed:", err);
    await prisma.emergencyRequest
      .update({ where: { id: emergency.id }, data: { status: "FAILED" } })
      .catch(() => undefined);
    return NextResponse.json(
      { emergencyId: emergency.id, status: "FAILED", error: "Dispatch service unavailable" },
      { status: 502 }
    );
  }
}
