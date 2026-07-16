import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveHospitalByCode } from "@/lib/hospital-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code");
  if (!code) return NextResponse.json({ error: "Hospital access ID required" }, { status: 401 });
  const identity = await resolveHospitalByCode(code);
  if (!identity) return NextResponse.json({ error: "Invalid hospital access ID" }, { status: 401 });

  const dispatches = await prisma.dispatch.findMany({
    where: { hospital: { name: identity.name } },
    include: {
      emergencyRequest: true,
      ambulance: true,
      hospital: { include: { resources: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return NextResponse.json(dispatches);
}
