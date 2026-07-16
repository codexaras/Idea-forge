import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hospitalIdentities } from "@/lib/hospital-auth";

export const dynamic = "force-dynamic";

/**
 * DISPATCH CONSOLE (demo): access IDs issued by central dispatch to each
 * hospital that has received a case. In production this would be a secured
 * 112-operator endpoint — shown here so the demo is self-serve.
 */
export async function GET() {
  const ids = await hospitalIdentities();
  const withCounts = await Promise.all(
    ids.map(async (h) => {
      const activeCases = await prisma.dispatch.count({
        where: { hospital: { name: h.name }, emergencyRequest: { status: { notIn: ["COMPLETED", "FAILED"] } } },
      });
      return { ...h, activeCases };
    })
  );
  return NextResponse.json(withCounts.sort((a, b) => b.activeCases - a.activeCases));
}
