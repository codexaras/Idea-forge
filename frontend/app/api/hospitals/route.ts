import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const hospitals = await prisma.hospital.findMany({
    include: { resources: true },
    orderBy: { name: "asc" },
  });
  return NextResponse.json(hospitals);
}
