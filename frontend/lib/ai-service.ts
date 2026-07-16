const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

export interface DispatchResult {
  emergency_id: string;
  status: "DISPATCHED" | "FAILED";
  failure_reason?: string | null;
  severity?: string | null;
  emergency_category?: string | null;
  required_resources: string[];
  assessment_source?: string | null;
  patient_latitude?: number | null;
  patient_longitude?: number | null;
  hospital?: Record<string, unknown> | null;
  ambulance?: Record<string, unknown> | null;
  additional_units?: Record<string, unknown>[];
  patients_count?: number;
  needed_equipment?: string[];
  route_to_patient?: RouteInfo | null;
  route_to_hospital?: RouteInfo | null;
}

export interface RouteInfo {
  distance_km: number;
  duration_min: number;
  geometry?: { type: string; coordinates: [number, number][] } | null;
  label: string;
}

export async function callDispatchService(payload: unknown): Promise<DispatchResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    const res = await fetch(`${AI_SERVICE_URL}/dispatch`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`AI service responded with ${res.status}`);
    }
    return (await res.json()) as DispatchResult;
  } finally {
    clearTimeout(timeout);
  }
}
