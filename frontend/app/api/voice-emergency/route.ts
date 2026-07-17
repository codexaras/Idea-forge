import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runDispatchPipeline } from "@/lib/dispatch-pipeline";
import { fetchNearbyHospitals } from "@/lib/nearby";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

/** AUTOMATIC alert to the saved emergency contact — best-effort, fire-and-forget,
 *  never delays a dispatch. Tries three channels in order:
 *   1. Local WhatsApp bridge (start-whatsapp.bat) → REAL WhatsApp to the
 *      contact's own number, sent from your linked WhatsApp. No third party.
 *   2. CallMeBot gateway (if CALLMEBOT_PHONE + CALLMEBOT_APIKEY set).
 *   3. Telegram bot (if TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID set). */
async function autoAlertContact(text: string, contactRaw?: string | null) {
  const m = (contactRaw ?? "").match(/(\+?\d[\d\s()-]{7,})/);
  let target = m ? m[1].replace(/\D/g, "") : (process.env.EMERGENCY_WHATSAPP ?? "").replace(/\D/g, "");
  if (target.length === 10) target = `91${target}`; // default to India country code

  // channel 0 — OFFICIAL Meta WhatsApp Cloud API (test number). Zero ban risk.
  const metaToken = process.env.WHATSAPP_TOKEN;
  const metaPhoneId = process.env.WHATSAPP_PHONE_ID;
  if (metaToken && metaPhoneId && target.length >= 11) {
    try {
      const r = await fetch(`https://graph.facebook.com/v20.0/${metaPhoneId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${metaToken}` },
        body: JSON.stringify({ messaging_product: "whatsapp", to: target, type: "text", text: { body: text } }),
        signal: AbortSignal.timeout(10000),
        cache: "no-store",
      });
      if (r.ok) return;
      console.error("Meta WhatsApp send failed:", await r.text().catch(() => r.status));
    } catch { /* try next channel */ }
  }

  // channel 0.5 — Twilio WhatsApp Sandbox (official, free trial, zero risk)
  const twSid = process.env.TWILIO_ACCOUNT_SID;
  const twTok = process.env.TWILIO_AUTH_TOKEN;
  if (twSid && twTok && target.length >= 11) {
    try {
      const form = new URLSearchParams({
        From: process.env.TWILIO_WHATSAPP_FROM || "whatsapp:+14155238886",
        To: `whatsapp:+${target}`,
        Body: text,
      });
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twSid}/Messages.json`, {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${twSid}:${twTok}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10000),
        cache: "no-store",
      });
      if (r.ok) return;
      console.error("Twilio WhatsApp send failed:", await r.text().catch(() => r.status));
    } catch { /* try next channel */ }
  }

  // channel 1 — own WhatsApp bridge, straight to the emergency contact's number
  if (target.length >= 11) {
    try {
      const r = await fetch(process.env.WA_BRIDGE_URL || "http://localhost:3100", {
        method: "POST",
        body: JSON.stringify({ phone: target, text }),
        signal: AbortSignal.timeout(20000),
        cache: "no-store",
      });
      if (r.ok) return;
    } catch { /* bridge offline — try next channel */ }
  }
  // channel 2 — CallMeBot gateway
  const cmbPhone = process.env.CALLMEBOT_PHONE;
  const cmbKey = process.env.CALLMEBOT_APIKEY;
  if (cmbPhone && cmbKey) {
    try {
      const r = await fetch(
        `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(cmbPhone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(cmbKey)}`,
        { signal: AbortSignal.timeout(8000), cache: "no-store" }
      );
      if (r.ok) return;
    } catch { /* try next channel */ }
  }
  // channel 3 — Telegram bot (free, extremely reliable)
  const tgToken = process.env.TELEGRAM_BOT_TOKEN;
  const tgChat = process.env.TELEGRAM_CHAT_ID;
  if (tgToken && tgChat) {
    try {
      await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: tgChat, text }),
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
    } catch { /* best-effort */ }
  }
}

function alertText(name: string, category: string, lat?: number | null, lon?: number | null, unit?: string, hospitalName?: string, contact?: string | null) {
  const loc = lat != null && lon != null ? ` Live location: https://maps.google.com/?q=${lat},${lon}` : "";
  const amb = unit ? ` Ambulance ${unit} dispatched${hospitalName ? ` to ${hospitalName}` : ""}.` : "";
  const who = contact ? ` (You are listed as ${name}'s emergency contact.)` : "";
  return `🚨 JeevanSetu EMERGENCY — ${name} needs help. ${category}.${loc}${amb}${who} — sent automatically by JeevanSetu Emergency AI`;
}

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
    silent?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const hasCoords = body.latitude != null && body.longitude != null;

  // SILENT SOS — caller cannot speak. No AI intake needed: treat as unknown
  // critical emergency at the device's GPS location, records attached (own device).
  if (body.silent === true) {
    if (!hasCoords) {
      return NextResponse.json({ status: "NEED_LOCATION", error: "Silent SOS requires location access. Please enable GPS." });
    }
    let sName = "Unknown (Silent SOS)", sPhone = "not provided", sAge = 0;
    let recordsSharedS = false, medicalSummaryS: string | null = null, condS: string | null = null;
    if (body.profileId) {
      const prof = await prisma.patientProfile.findUnique({ where: { id: body.profileId } }).catch(() => null);
      if (prof) {
        sName = prof.name; sPhone = prof.phone; sAge = prof.age; condS = prof.conditions;
        recordsSharedS = true;
        medicalSummaryS = [
          `Blood group: ${prof.bloodGroup ?? "unknown"}`,
          prof.conditions ? `Conditions: ${prof.conditions}` : null,
          prof.medications ? `Medications: ${prof.medications}` : null,
          prof.allergies ? `Allergies: ${prof.allergies}` : null,
          prof.emergencyContact ? `Emergency contact: ${prof.emergencyContact}` : null,
        ].filter(Boolean).join(" · ");
      }
    }
    const silentEmergency = await prisma.emergencyRequest.create({
      data: {
        patientName: sName,
        phone: sPhone,
        age: sAge,
        symptoms: "SILENT SOS — caller could not speak. Unknown critical emergency: possible choking, unconsciousness, stroke or personal danger. Immediate response required.",
        existingConditions: condS,
        profileId: body.profileId ?? null,
        recordsShared: recordsSharedS,
        medicalSummary: medicalSummaryS,
        address: "Live GPS location from caller's device (Silent SOS)",
        latitude: body.latitude ?? null,
        longitude: body.longitude ?? null,
        status: "ASSESSING",
      },
    });
    try {
      const outcome = await runDispatchPipeline(silentEmergency.id);
      if (outcome.status === "DISPATCHED") {
        const rh = outcome.result?.hospital as { name?: string; phone?: string } | undefined;
        const ra = outcome.result?.ambulance as { vehicle_no?: string; driver_name?: string; driver_phone?: string } | undefined;
        const eta = (outcome.result?.route_to_patient as { duration_min?: number } | undefined)?.duration_min;
        const msg = [
          `🚨 *JeevanSetu EMERGENCY* — ${sName} triggered a *SILENT SOS* (could not speak). You are their emergency contact.`,
          `Possible: choking, unconsciousness, stroke or personal danger. Severity: ${outcome.result?.severity ?? "CRITICAL"}.`,
          medicalSummaryS ? `Medical file (shared with hospital): ${medicalSummaryS}` : null,
          `📍 Live location: https://maps.google.com/?q=${body.latitude},${body.longitude}`,
          ra ? `🚑 Ambulance ${ra.vehicle_no ?? ""} · Driver ${ra.driver_name ?? "paramedic"}${ra.driver_phone ? ` · ${ra.driver_phone}` : ""}${eta ? ` · reaching in ~${Math.max(1, Math.round(eta))} min` : ""}` : null,
          rh ? `🏥 Being taken to: ${rh.name ?? ""}${rh.phone ? ` · Ph ${rh.phone}` : ""}` : null,
          `Please try calling them NOW. — sent automatically by JeevanSetu ✚`,
        ].filter(Boolean).join("\n");
        void autoAlertContact(msg, medicalSummaryS);
      }
      return NextResponse.json({
        emergencyId: silentEmergency.id,
        status: outcome.status,
        failureReason: outcome.failureReason,
        intake: { detectedLanguage: "Silent", transcript: null, symptoms: "Silent SOS", forSelf: recordsSharedS, recordsShared: recordsSharedS, source: "silent_sos" },
      });
    } catch (err) {
      console.error("Silent SOS dispatch failed:", err);
      await prisma.emergencyRequest.update({ where: { id: silentEmergency.id }, data: { status: "FAILED" } }).catch(() => undefined);
      return NextResponse.json({ emergencyId: silentEmergency.id, status: "FAILED", error: "Dispatch service unavailable" }, { status: 502 });
    }
  }

  if (!body.audioBase64 && !body.transcript) {
    return NextResponse.json({ error: "No audio or transcript provided" }, { status: 400 });
  }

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
    // AUTOMATIC FAMILY ALERT: fires when the caller is reporting about
    // THEMSELVES (same for_self detection that attaches medical records) —
    // the emergency contact receives the full picture, hands-free.
    if (outcome.status === "DISPATCHED" && (intake.for_self ?? false)) {
      const rh = outcome.result?.hospital as { name?: string; phone?: string } | undefined;
      const ra = outcome.result?.ambulance as { vehicle_no?: string; driver_name?: string; driver_phone?: string } | undefined;
      const eta = (outcome.result?.route_to_patient as { duration_min?: number } | undefined)?.duration_min;
      const msg = [
        `🚨 *JeevanSetu EMERGENCY* — ${emergency.patientName}${emergency.age > 0 ? `, ${emergency.age}` : ""} reported an emergency for THEMSELVES. You are their emergency contact.`,
        `Condition: ${outcome.result?.emergency_category ?? "Medical emergency"} · Severity: ${outcome.result?.severity ?? "assessing"}.`,
        `In their words: "${intake.symptoms}"`,
        medicalSummary ? `Medical file (shared with hospital): ${medicalSummary}` : null,
        hasCoords ? `📍 Live location: https://maps.google.com/?q=${body.latitude},${body.longitude}` : `Location: ${address ?? "unknown"}`,
        ra ? `🚑 Ambulance ${ra.vehicle_no ?? ""} · Driver ${ra.driver_name ?? "paramedic"}${ra.driver_phone ? ` · ${ra.driver_phone}` : ""}${eta ? ` · reaching in ~${Math.max(1, Math.round(eta))} min` : ""}` : null,
        rh ? `🏥 Being taken to: ${rh.name ?? ""}${rh.phone ? ` · Ph ${rh.phone}` : ""}` : null,
        `Please call them now. — sent automatically by JeevanSetu ✚`,
      ].filter(Boolean).join("\n");
      void autoAlertContact(msg, profile?.emergencyContact ?? null);
    }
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
