import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

export const dynamic = "force-dynamic";

const profileSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(120),
  age: z.coerce.number().int().min(0).max(130),
  phone: z.string().min(5).max(20),
  bloodGroup: z.string().max(10).optional().or(z.literal("")),
  conditions: z.string().max(2000).optional().or(z.literal("")),
  medications: z.string().max(2000).optional().or(z.literal("")),
  allergies: z.string().max(2000).optional().or(z.literal("")),
  emergencyContact: z.string().max(120).optional().or(z.literal("")),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const d = parsed.data;
  const data = {
    name: d.name,
    age: d.age,
    phone: d.phone,
    bloodGroup: d.bloodGroup || null,
    conditions: d.conditions || null,
    medications: d.medications || null,
    allergies: d.allergies || null,
    emergencyContact: d.emergencyContact || null,
  };
  const profile = d.id
    ? await prisma.patientProfile.update({ where: { id: d.id }, data }).catch(() => prisma.patientProfile.create({ data }))
    : await prisma.patientProfile.create({ data });
  return NextResponse.json(profile);
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const profile = await prisma.patientProfile.findUnique({ where: { id } });
  if (!profile) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(profile);
}
