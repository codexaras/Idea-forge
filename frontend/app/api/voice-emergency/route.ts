import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runDispatchPipeline } from "@/lib/dispatch-pipeline";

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

  // 1. Extract structured fields from the voice message (any language)
  let intake: VoiceIntake;
  try {
    const res = await fetch(`${AI_SERVICE_URL}/voice-intake`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audio_base64: body.audioBase64 ?? null,
        mime_type: body.mimeType ?? "audio/webm",
        transcript: body.transcript ?? null,
      }),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`voice-intake ${res.status}`);
    intake = await res.json();
  } catch (err) {
    console.error("Voice intake failed:", err);
    return NextResponse.json(
      { error: "Voice service unavailable. Is the AI service running?" },
      { status: 502 }
    );
  }

  const hasCoords = body.latitude != null && body.longitude != null;
  const address =
    intake.address ||
    (hasCoords ? "Live GPS location from caller's device" : null);

  if (!address && !hasCoords) {
    return NextResponse.json({
      status: "NEED_LOCATION",
      intake,
      error:
        "Could not determine the emergency location. Please enable location access or say the address clearly and try again.",
    });
  }

  // 2. Store the emergency (voice defaults for missing fields)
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

  // 3. Run the same autonomous dispatch flow
  try {
    const outcome = await runDispatchPipeline(emergency.id);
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
