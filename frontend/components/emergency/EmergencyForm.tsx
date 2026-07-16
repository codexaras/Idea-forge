"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const STEPS = [
  "Storing emergency…",
  "AI assessing severity…",
  "Matching hospitals & beds…",
  "Selecting closest ambulance…",
  "Calculating routes…",
  "Creating dispatch…",
];

export default function EmergencyForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);

    const ticker = setInterval(
      () => setStep((s) => Math.min(s + 1, STEPS.length - 1)),
      2500
    );

    const fd = new FormData(e.currentTarget);
    const payload = {
      patientName: fd.get("patientName"),
      phone: fd.get("phone"),
      age: fd.get("age"),
      symptoms: fd.get("symptoms"),
      existingConditions: fd.get("existingConditions") || "",
      address: fd.get("address"),
      latitude: fd.get("latitude") ? Number(fd.get("latitude")) : null,
      longitude: fd.get("longitude") ? Number(fd.get("longitude")) : null,
    };

    try {
      const res = await fetch("/api/emergency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (res.status === 400) {
        setFieldErrors(data.details ?? {});
        setError(data.error ?? "Validation failed");
        return;
      }
      if (!data.emergencyId) {
        setError(data.error ?? "Something went wrong. Please try again.");
        return;
      }
      router.push(`/emergency/result/${data.emergencyId}`);
    } catch {
      setError("Could not reach the server. Is the backend running?");
    } finally {
      clearInterval(ticker);
      setSubmitting(false);
    }
  }

  function useMyLocation() {
    navigator.geolocation?.getCurrentPosition((pos) => {
      (document.getElementById("latitude") as HTMLInputElement).value = String(pos.coords.latitude);
      (document.getElementById("longitude") as HTMLInputElement).value = String(pos.coords.longitude);
    });
  }

  const input =
    "w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm focus:border-red-500 focus:outline-none";
  const label = "block text-sm font-medium text-slate-300 mb-1";
  const err = (k: string) =>
    fieldErrors[k] ? <p className="text-xs text-red-400 mt-1">{fieldErrors[k][0]}</p> : null;

  if (submitting) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-10 text-center">
        <div className="mx-auto mb-6 h-12 w-12 animate-spin rounded-full border-4 border-slate-700 border-t-red-500" />
        <p className="text-lg font-semibold">{STEPS[step]}</p>
        <p className="text-sm text-slate-400 mt-2">
          The autonomous dispatcher is working — this takes a few seconds.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-xl border border-slate-800 bg-slate-900 p-6">
      {error && (
        <div className="rounded-lg border border-red-800 bg-red-950 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={label} htmlFor="patientName">Patient name *</label>
          <input className={input} id="patientName" name="patientName" required maxLength={120} />
          {err("patientName")}
        </div>
        <div>
          <label className={label} htmlFor="phone">Phone number *</label>
          <input className={input} id="phone" name="phone" required maxLength={20} />
          {err("phone")}
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={label} htmlFor="age">Age *</label>
          <input className={input} id="age" name="age" type="number" min={0} max={130} required />
          {err("age")}
        </div>
        <div>
          <label className={label} htmlFor="existingConditions">Existing medical conditions</label>
          <input className={input} id="existingConditions" name="existingConditions" placeholder="e.g. diabetes, heart disease" />
        </div>
      </div>
      <div>
        <label className={label} htmlFor="symptoms">Symptoms *</label>
        <textarea className={input} id="symptoms" name="symptoms" rows={3} required placeholder="Describe what is happening, e.g. severe chest pain and difficulty breathing" />
        {err("symptoms")}
      </div>
      <div>
        <label className={label} htmlFor="address">Emergency address *</label>
        <input className={input} id="address" name="address" required placeholder="Street, area, city" />
        {err("address")}
      </div>
      <div className="grid sm:grid-cols-3 gap-4 items-end">
        <div>
          <label className={label} htmlFor="latitude">Latitude (optional)</label>
          <input className={input} id="latitude" name="latitude" type="number" step="any" />
        </div>
        <div>
          <label className={label} htmlFor="longitude">Longitude (optional)</label>
          <input className={input} id="longitude" name="longitude" type="number" step="any" />
        </div>
        <button type="button" onClick={useMyLocation} className="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:border-slate-500">
          📍 Use my location
        </button>
      </div>
      <p className="text-xs text-slate-500">
        If coordinates are empty, the address is geocoded automatically.
      </p>
      <button type="submit" className="rounded-lg bg-red-600 hover:bg-red-500 px-6 py-3 font-bold text-lg">
        🚨 Dispatch Ambulance Now
      </button>
    </form>
  );
}
