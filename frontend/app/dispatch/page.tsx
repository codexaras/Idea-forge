"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Shell from "@/components/ops/Shell";

const STEPS = [
  "Storing emergency…",
  "AI assessing severity…",
  "Matching hospitals & beds…",
  "Selecting closest ambulance…",
  "Calculating routes…",
  "Creating dispatch…",
];

const input =
  "w-full bg-surface-container-low border border-white/5 rounded-lg py-3 px-4 focus:ring-2 focus:ring-primary focus:outline-none text-on-surface placeholder:text-white/20 text-body-md";
const label = "text-label-md uppercase text-on-surface-variant font-semibold";

export default function IntakePage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [profileId, setProfileId] = useState<string | null>(null);
  const [forSelf, setForSelf] = useState(false);

  useEffect(() => {
    setProfileId(localStorage.getItem("pd_profile_id"));
  }, []);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);
    const ticker = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 2500);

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
      profileId: forSelf ? profileId : null,
      forSelf,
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
      router.push(`/live/${data.emergencyId}`);
    } catch {
      setError("Could not reach the server. Are both servers running?");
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

  const err = (k: string) =>
    fieldErrors[k] ? <p className="text-label-md text-error mt-1">{fieldErrors[k][0]}</p> : null;

  return (
    <Shell title="Emergency Intake">
      <div className="max-w-5xl mx-auto py-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-8">
          <div>
            <h2 className="text-headline-lg md:text-display-lg font-black text-on-surface">
              Emergency Request Intake
            </h2>
            <p className="text-on-surface-variant text-body-sm mt-1">
              Priority routing · AI triage runs automatically on dispatch
            </p>
          </div>
          <div className="bg-error-container/20 border border-error/30 px-4 py-2 rounded-lg flex items-center gap-2 text-error w-fit">
            <span className="material-symbols-outlined animate-pulse mso-fill">timer</span>
            <span className="font-bold text-body-sm">EVERY SECOND COUNTS</span>
          </div>
        </div>

        {submitting ? (
          <div className="glass-panel rounded-2xl p-16 text-center">
            <div className="mx-auto mb-6 h-14 w-14 animate-spin rounded-full border-4 border-surface-container-highest border-t-primary" />
            <p className="text-headline-md font-bold">{STEPS[step]}</p>
            <p className="text-body-sm text-on-surface-variant mt-2">
              The autonomous dispatcher is working — a few seconds.
            </p>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="grid grid-cols-12 gap-6">
            {error && (
              <div className="col-span-12 rounded-lg border border-error/30 bg-error-container/20 px-4 py-3 text-body-sm text-on-error-container">
                {error}
              </div>
            )}

            <section className="col-span-12 lg:col-span-5 glass-panel rounded-xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-2 border-b border-white/10 pb-4">
                <span className="material-symbols-outlined text-secondary">person</span>
                <h3 className="text-[20px] font-bold">Patient Details</h3>
              </div>
              {profileId && (
                <label className="flex items-start gap-3 rounded-lg bg-secondary/5 border border-secondary/20 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={forSelf}
                    onChange={(e) => setForSelf(e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-white/20 bg-surface-container text-secondary focus:ring-secondary"
                  />
                  <span className="text-body-sm text-on-surface">
                    <b>This emergency is for me</b> — attach my saved medical records and send them to the receiving hospital.
                  </span>
                </label>
              )}
              <div className="flex flex-col gap-1.5">
                <label className={label} htmlFor="patientName">Full name *</label>
                <input className={input} id="patientName" name="patientName" required maxLength={120} placeholder="Unknown Patient" />
                {err("patientName")}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className={label} htmlFor="age">Age *</label>
                  <input className={input} id="age" name="age" type="number" min={0} max={130} required placeholder="--" />
                  {err("age")}
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className={label} htmlFor="phone">Contact phone *</label>
                  <input className={input} id="phone" name="phone" required maxLength={20} placeholder="+91 00000 00000" />
                  {err("phone")}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className={label} htmlFor="existingConditions">Existing conditions</label>
                <input className={input} id="existingConditions" name="existingConditions" placeholder="e.g. diabetes, heart disease" />
              </div>
            </section>

            <section className="col-span-12 lg:col-span-7 glass-panel rounded-xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-2 border-b border-white/10 pb-4">
                <span className="material-symbols-outlined text-primary">medical_services</span>
                <h3 className="text-[20px] font-bold">Emergency Severity</h3>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className={label} htmlFor="symptoms">Symptom description *</label>
                <textarea
                  className={`${input} resize-none`}
                  id="symptoms"
                  name="symptoms"
                  rows={5}
                  required
                  placeholder="Describe breathing, pulse, pain and visible injuries…"
                />
                {err("symptoms")}
              </div>
              <p className="text-label-md text-on-surface-variant uppercase">
                Severity, category and required resources are determined automatically by the AI —
                no manual triage needed.
              </p>
            </section>

            <section className="col-span-12 glass-panel rounded-xl p-6 flex flex-col gap-5">
              <div className="flex items-center gap-2 border-b border-white/10 pb-4">
                <span className="material-symbols-outlined text-tertiary">location_on</span>
                <h3 className="text-[20px] font-bold">Incident Location</h3>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className={label} htmlFor="address">Primary address *</label>
                <input className={input} id="address" name="address" required placeholder="Street, area, city" />
                {err("address")}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div className="flex flex-col gap-1.5">
                  <label className={label} htmlFor="latitude">Latitude</label>
                  <input className={input} id="latitude" name="latitude" type="number" step="any" placeholder="auto" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className={label} htmlFor="longitude">Longitude</label>
                  <input className={input} id="longitude" name="longitude" type="number" step="any" placeholder="auto" />
                </div>
                <button
                  type="button"
                  onClick={useMyLocation}
                  className="py-3 rounded-lg border border-white/10 bg-surface-container hover:bg-surface-bright transition-colors font-bold text-body-sm flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-secondary">my_location</span>
                  Use GPS Location
                </button>
              </div>
              <p className="text-label-md text-on-surface-variant uppercase">
                Empty coordinates are geocoded from the address automatically.
              </p>
            </section>

            <div className="col-span-12 pt-2">
              <button
                type="submit"
                className="w-full group relative overflow-hidden bg-gradient-to-r from-error-container to-primary-container py-6 rounded-2xl flex items-center justify-center gap-4 transition-all hover:brightness-110 active:scale-[0.98] emergency-glow text-on-error-container"
              >
                <span className="material-symbols-outlined mso-fill" style={{ fontSize: 36 }}>emergency_share</span>
                <span className="text-2xl font-black tracking-tight uppercase">Dispatch Ambulance</span>
              </button>
              <p className="text-center text-on-surface-variant text-label-md mt-4 uppercase tracking-[0.2em] font-bold">
                Confirming will autonomously assign the nearest suitable unit immediately
              </p>
            </div>
          </form>
        )}
      </div>
    </Shell>
  );
}
