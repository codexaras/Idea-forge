import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const emergencies = await prisma.emergencyRequest.findMany({
    include: { dispatch: { include: { hospital: true, ambulance: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return NextResponse.json(emergencies);
}
