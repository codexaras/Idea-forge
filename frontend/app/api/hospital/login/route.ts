import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveHospitalByCode } from "@/lib/hospital-auth";

export const dynamic = "force-dynamic";

/** Hospital signs in with its unique access ID. */
export async function POST(req: Request) {
  let body: { accessId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.accessId) return NextResponse.json({ error: "Access ID required" }, { status: 400 });

  const identity = await resolveHospitalByCode(body.accessId);
  if (!identity) {
    return NextResponse.json({ error: "Invalid hospital access ID" }, { status: 401 });
  }
  const latest = await prisma.hospital.findFirst({
    where: { name: identity.name },
    orderBy: { createdAt: "desc" },
    include: { resources: true },
  });
  return NextResponse.json({
    code: identity.code,
    name: identity.name,
    address: identity.address,
    resources: latest?.resources ?? null,
    updatedAt: latest?.updatedAt ?? new Date().toISOString(),
  });
}
