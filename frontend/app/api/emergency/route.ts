import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { emergencySchema } from "@/lib/validation";
import { runDispatchPipeline } from "@/lib/dispatch-pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = emergencySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }
  const input = parsed.data;

  const emergency = await prisma.emergencyRequest.create({
    data: {
      patientName: input.patientName,
      phone: input.phone,
      age: input.age,
      symptoms: input.symptoms,
      existingConditions: input.existingConditions || null,
      address: input.address,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      status: "ASSESSING",
    },
  });

  try {
    const outcome = await runDispatchPipeline(emergency.id);
    return NextResponse.json({
      emergencyId: emergency.id,
      status: outcome.status,
      failureReason: outcome.failureReason,
      result: outcome.result,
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
