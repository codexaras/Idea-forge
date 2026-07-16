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
