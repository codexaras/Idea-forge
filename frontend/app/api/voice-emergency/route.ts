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
  source: string;
}

export async function POST(req: Request) {
  let body: {
    audioBase64?: string;
    mimeType?: string;
    transcript?: string;
    latitude?: number | null;
    longitude?: number | null;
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

  const emergency = await prisma.emergencyRequest.create({
    data: {
      patientName: intake.patient_name || "Unknown (voice call)",
      phone: intake.phone || "not provided",
      age: intake.age ?? 40,
      symptoms: intake.symptoms,
      existingConditions: intake.existing_conditions || null,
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
