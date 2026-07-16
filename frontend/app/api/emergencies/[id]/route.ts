import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const emergency = await prisma.emergencyRequest.findUnique({
    where: { id: params.id },
    include: { dispatch: { include: { hospital: { include: { resources: true } }, ambulance: true } } },
  });
  if (!emergency) {
    return NextResponse.json({ error: "Emergency not found" }, { status: 404 });
  }
  return NextResponse.json(emergency);
}

const ALLOWED = ["EN_ROUTE_TO_PATIENT", "PATIENT_PICKED_UP", "EN_ROUTE_TO_HOSPITAL", "COMPLETED"] as const;

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  let body: { status?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const status = body.status as (typeof ALLOWED)[number];
  if (!ALLOWED.includes(status)) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }
  const emergency = await prisma.emergencyRequest.update({
    where: { id: params.id },
    data: { status },
    include: { dispatch: true },
  }).catch(() => null);
  if (!emergency) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (emergency.dispatch) {
    await prisma.dispatch.update({ where: { id: emergency.dispatch.id }, data: { status } }).catch(() => undefined);
    if (status === "COMPLETED") {
      await prisma.ambulance
        .update({ where: { id: emergency.dispatch.ambulanceId }, data: { status: "AVAILABLE" } })
        .catch(() => undefined);
    }
  }
  return NextResponse.json({ ok: true, status });
}
