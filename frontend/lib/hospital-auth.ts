import { prisma } from "@/lib/prisma";

/**
 * Hospital access control (hackathon scope).
 * Each hospital's unique access ID is derived from its FIRST database record:
 * "H-" + last 6 chars of the row id. Only central dispatch (and the hospital
 * itself) knows this ID — the dashboard resolves data strictly from the ID
 * server-side, so no hospital can read another hospital's cases.
 */
export interface HospitalIdentity {
  code: string;
  name: string;
  address: string;
}

function codeFor(id: string) {
  return `H-${id.slice(-6).toUpperCase()}`;
}

export async function hospitalIdentities(): Promise<HospitalIdentity[]> {
  const rows = await prisma.hospital.findMany({
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, address: true },
  });
  const seen = new Map<string, HospitalIdentity>();
  for (const r of rows) {
    if (!seen.has(r.name)) seen.set(r.name, { code: codeFor(r.id), name: r.name, address: r.address });
  }
  return Array.from(seen.values());
}

export async function resolveHospitalByCode(code: string): Promise<HospitalIdentity | null> {
  const clean = code.trim().toUpperCase();
  const all = await hospitalIdentities();
  return all.find((h) => h.code === clean) ?? null;
}
