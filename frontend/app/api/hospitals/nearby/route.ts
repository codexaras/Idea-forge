import { NextResponse } from "next/server";
import { fetchNearbyHospitals } from "@/lib/nearby";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lat = parseFloat(searchParams.get("lat") ?? "");
  const lon = parseFloat(searchParams.get("lon") ?? "");
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return NextResponse.json({ error: "lat and lon are required" }, { status: 400 });
  }
  const hospitals = await fetchNearbyHospitals(lat, lon);
  return NextResponse.json(hospitals);
}
