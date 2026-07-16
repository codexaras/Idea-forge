import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const ambulances = await prisma.ambulance.findMany({ orderBy: { vehicleNo: "asc" } });
  return NextResponse.json(ambulances);
}
